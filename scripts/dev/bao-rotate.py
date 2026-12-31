#!/usr/bin/env python3
"""Renew the three local OpenBao periodic tokens: `~/.config/rediacc/bao-{release,admin,pr}-token`.

    scripts/dev/bao-rotate.py [--kind release|admin|pr]... [--remint] [--dry-run] [--period 768h]

WHAT IT DOES. For each kind it first RENEWS the token with itself (`auth/token/renew-self`, which resets a periodic token's period). A token that is already expired or revoked answers 403, and only then is a RE-MINT with the admin token tried: an orphan periodic token carrying the policy the map's `local_tokens` names for the kind is created, proved with `lookup-self` (the period and the policy must be the ones asked for), and only then written. `--remint` skips the renewal and mints a fresh token for every selected kind, revoking the old one once the new file is in place. `--dry-run` contacts nothing and writes nothing: it prints what each kind would do.

NOTHING IS PRINTED, NOTHING TRAVELS ON ARGV. The tokens come from the 0600 files (read through `rediacc_ci.core.bao_env.file_token`, which refuses a group- or world-readable file or directory) and go to OpenBao over HTTPS in the `X-Vault-Token` header; there is no token flag, no environment override and no stdin path, and any argument shaped like a token or named `--token`/`--value` is refused before anything runs. The output is one line per kind: `<kind> renewed|re-minted|would renew|would re-mint|REFUSED: <reason>`, with no token and no fragment of one.

ATOMIC AND 0600. A new token is written to a temporary file made with `O_EXCL` at mode 0600 in the token directory, fsynced, and moved over the old file with `os.replace`, so a reader sees the old token or the new one, never a half-written file. A `.tmp` file a crash left behind is removed before the next write.

A RE-MINT IS REFUSED UNDER THE COMMITTED POLICIES. It is asked for with the admin token, and `local-admin` grants nothing on `auth/token/create-orphan`, because the right to make tokens is the right to make one with any policy. So a dead token of any kind, the admin one included, ends in `REFUSED: minting failed (credential)`, and `--remint` ends there too, with every file left as it was. The operator then makes the token with the root token: *A dead token* in `docs/agent-reference/secrets.md`. The re-mint works only against a server whose admin policy still has that right.

Seams (tests only, never a door round the token files): BAO_ADDR, BAO_ENV_ROOT, XDG_CONFIG_HOME, BAO_RETRY_DELAYS and BAO_ACTION_DIR, all read by `rediacc_ci.core.bao_env`.
"""

from __future__ import annotations

import argparse
import importlib
import importlib.util
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_SPEC = importlib.util.spec_from_file_location(
    "_rediacc_paths", ROOT / ".ci" / "rediacc_ci" / "paths.py"
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("cannot load the bootstrap module")
_PATHS = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_PATHS)
_PATHS.on_sys_path(ROOT / ".ci")
bao_env = importlib.import_module("rediacc_ci.core.bao_env")

TAG = "bao-rotate: "
PERIOD_DEFAULT = "768h"
PERIOD_RE = re.compile(r"^[1-9][0-9]*h$")
#: The local token kinds, in the order they are worked. The policy each one carries when it is re-minted is the map's `local_tokens.<kind>.policy` (`policies`), refused unless it is the kind's `ALLOWED` one, the same entry `bao_map` renders the policies from and `rediacc_ci.ops.bao_policies check` compares the live binding against.
KINDS = ("release", "admin", "pr")
#: The only policy each kind may be minted with, whatever the map says. The map chooses, this allowlist bounds it: a map edit naming `root`, `default`, another kind's policy or an unknown name is refused before the admin token mints anything (review 5409f545.1).
ALLOWED = {"release": "local-release", "admin": "local-admin", "pr": "pr-safe"}


class RefusedError(Exception):
    """A refusal for one kind; the text carries no token."""


def period_seconds(period: str) -> int:
    return int(period[:-1]) * 3600


def _delays(bc) -> tuple[float, ...]:
    raw = os.environ.get("BAO_RETRY_DELAYS", "")
    try:
        return tuple(float(x) for x in raw.split(",") if x.strip()) if raw else bc.RETRY_DELAYS_S
    except ValueError:
        raise RefusedError("BAO_RETRY_DELAYS is not a comma-separated list of seconds") from None


def _call(doc: dict, method: str, path: str, token: str, body: dict | None = None) -> dict:
    bc = bao_env.client()
    url = "%s/v1/%s" % (bao_env.addr(doc).rstrip("/"), path)
    return bc.request(method, url, token=token, body=body, what=path, delays=_delays(bc))


def token_path(kind: str) -> str:
    return os.path.join(bao_env.token_dir(), bao_env.TOKEN_FILES[kind])


def write_token_atomic(path: str, token: str) -> None:
    """Write `token` at `path`: a 0600 temporary file in the same directory, fsynced, then `os.replace`."""
    directory = os.path.dirname(path)
    os.makedirs(directory, mode=0o700, exist_ok=True)
    tmp = path + ".tmp"
    if os.path.lexists(tmp):
        os.unlink(tmp)
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fd = -1
            fh.write(token + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except BaseException:
        if fd != -1:
            os.close(fd)
        if os.path.lexists(tmp):
            os.unlink(tmp)
        raise
    dfd = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)


def renew(doc: dict, token: str, period: str) -> bool:
    """True when the token renewed; False when OpenBao refuses it as expired or revoked. Any other failure raises."""
    bc = bao_env.client()
    try:
        _call(doc, "POST", "auth/token/renew-self", token, {"increment": period})
    except bc.BaoError as exc:
        if exc.kind == bc.CREDENTIAL:
            return False
        raise RefusedError("renewing failed (%s)" % exc.kind) from None
    return True


def policies(doc: dict, kind: str) -> tuple[str, ...]:
    """The policies a re-minted `kind` token carries: the map's `local_tokens.<kind>.policy`. Raises RefusedError when the map names none, or a policy other than the kind's `ALLOWED` one."""
    tokens = doc.get("local_tokens")
    entry = tokens.get(kind) if isinstance(tokens, dict) else None
    policy = entry.get("policy") if isinstance(entry, dict) else None
    if not isinstance(policy, str) or not policy:
        raise RefusedError(
            "%s names no local_tokens.%s.policy; nothing is minted" % (bao_env.MAP_REL, kind)
        )
    if policy != ALLOWED.get(kind):
        raise RefusedError(
            "%s names local_tokens.%s.policy %r; a %s token is only ever minted with %s, nothing is minted"
            % (bao_env.MAP_REL, kind, policy, kind, ALLOWED.get(kind, "nothing"))
        )
    return (policy,)


def mint(doc: dict, admin_token: str, kind: str, period: str) -> str:
    """A new orphan periodic token for `kind`, proved with lookup-self before it is returned."""
    bc = bao_env.client()
    wanted = policies(doc, kind)
    body = {
        "policies": list(wanted),
        "period": period,
        "renewable": True,
        "display_name": "local-%s" % kind,
        "no_parent": True,
    }
    try:
        answer = _call(doc, "POST", "auth/token/create-orphan", admin_token, body)
    except bc.BaoError as exc:
        raise RefusedError("minting failed (%s)" % exc.kind) from None
    raw_auth = answer.get("auth")
    auth: dict = raw_auth if isinstance(raw_auth, dict) else {}
    fresh = auth.get("client_token")
    if not isinstance(fresh, str) or not fresh:
        raise RefusedError("minting answered no token")
    try:
        data = _call(doc, "GET", "auth/token/lookup-self", fresh).get("data") or {}
    except bc.BaoError as exc:
        raise RefusedError("the new token does not authenticate (%s)" % exc.kind) from None
    if not set(wanted) <= set(data.get("policies") or []):
        raise RefusedError("the new token lacks the %s policy" % "/".join(wanted))
    if int(data.get("period") or 0) != period_seconds(period):
        raise RefusedError("the new token is not periodic at %s" % period)
    return fresh


def revoke(doc: dict, old_token: str) -> bool:
    bc = bao_env.client()
    try:
        _call(doc, "POST", "auth/token/revoke-self", old_token)
    except bc.BaoError:
        return False
    return True


def rotate_one(doc: dict, kind: str, *, remint: bool, dry_run: bool, period: str) -> str:
    try:
        # The file itself: with a door open, `read_token` answers the window's token, which cannot be renewed.
        current = bao_env.file_token(kind)
    except bao_env.RefusalError as exc:
        if not remint and not dry_run:
            # A missing or unreadable file is re-minted only when asked: an unreadable mode is the operator's to look at.
            raise RefusedError(str(exc).splitlines()[0]) from None
        current = ""
    if dry_run:
        return "would re-mint" if remint or not current else "would renew"
    if current and not remint and renew(doc, current, period):
        return "renewed"
    try:
        admin = bao_env.read_token("admin")
    except bao_env.RefusalError:
        raise RefusedError(
            "re-minting needs a working admin token (%s)" % bao_env.TOKEN_FILES["admin"]
        ) from None
    fresh = mint(doc, admin, kind, period)
    write_token_atomic(token_path(kind), fresh)
    if current:
        revoke(doc, current)
    return "re-minted"


def parse(argv: list[str]) -> argparse.Namespace:
    ap = argparse.ArgumentParser(prog="bao-rotate.py", description=__doc__.split("\n\n", 1)[0])
    ap.add_argument("--kind", action="append", choices=KINDS, default=None)
    ap.add_argument("--remint", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--period", default=PERIOD_DEFAULT)
    return ap.parse_args(argv)


def main(argv: list[str]) -> int:
    refusal = bao_env.argv_refusal(argv, [])
    if refusal:
        print(TAG + "refused: " + refusal, file=sys.stderr)
        return 2
    try:
        args = parse(argv)
    except SystemExit as exc:
        return 0 if exc.code == 0 else 2
    if not PERIOD_RE.match(args.period):
        print(TAG + "--period is whole hours, for example 768h", file=sys.stderr)
        return 2
    try:
        doc = bao_env.load_map()
    except bao_env.RefusalError as exc:
        print(TAG + str(exc), file=sys.stderr)
        return 1
    wanted = args.kind or list(KINDS)
    # Admin last: re-minting the others needs the admin token while it is still good.
    order = [k for k in KINDS if k != "admin" and k in wanted] + (
        ["admin"] if "admin" in wanted else []
    )
    rc = 0
    for kind in order:
        try:
            verdict = rotate_one(
                doc, kind, remint=args.remint, dry_run=args.dry_run, period=args.period
            )
        except RefusedError as exc:
            verdict = "REFUSED: %s" % exc
            rc = 1
        print("%s %s" % (kind, verdict))
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

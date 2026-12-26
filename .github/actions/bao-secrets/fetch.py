"""The bao-secrets composite action's one step: resolve names through the map, get an OpenBao token, read each path, mask and export.

Usage (from action.yml): python3 -I "$BAO_FETCH"
Environment:
  REQUESTED     one `NAME` or `NAME > ENV_NAME` per line, `#` comments allowed (the bws-secrets grammar);
  MAP           path of .ci/config/bao-secret-map.json;
  BAO_ROLE      a JWT role on the `gha` mount; the OIDC token is requested for audience https://bao.rediacc.io;
  BAO_INPUT_TOKEN  an OpenBao token instead (the pull-request path, repo secret BAO_PR_TOKEN); exactly one of the two;
  BAO_ADDR      the server, default https://bao.rediacc.io;
  ACTIONS_ID_TOKEN_REQUEST_URL / _TOKEN  set by the runner only under `id-token: write`;
  BAO_RETRY_DELAYS  comma-separated seconds between attempts (default 1,2,4,8), a test seam;
  GITHUB_ENV, GITHUB_OUTPUT.

ORDER IS THE CONTRACT. Every line is parsed and every name resolved through the map before any network call, so a typo or an unmapped name fails naming itself and costs no login. Every value is read before anything is exported, so a failed read leaves GITHUB_ENV untouched rather than handing later steps half of the job's secrets.

NO VALUE IS PRINTED. The token, the OIDC token and every value (each line of a multi-line value too, since GitHub masks line by line) are registered with `::add-mask::` before anything else can print them; values go only to GITHUB_ENV inside a heredoc whose delimiter is random and checked against the value.

`class` is written to GITHUB_OUTPUT on every exit: clean, transient, credential, absent or wiring. A transient failure (a connection failure, a timeout, a 429 or a 5xx after every retry) is an OpenBao outage, never a reason to rotate anything, and the annotation says so.
"""

from __future__ import annotations

import importlib.util
import json
import os
import secrets
import sys


def _load_client():
    """`bao_client.py` beside this file, loaded by path: the step runs under `python3 -I`, which puts no script directory on sys.path."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bao_client.py")
    spec = importlib.util.spec_from_file_location("bao_client", path)
    if spec is None or spec.loader is None:
        raise ImportError("bao_client.py cannot be loaded from %s" % path)
    module = importlib.util.module_from_spec(spec)
    sys.modules["bao_client"] = module
    spec.loader.exec_module(module)
    return module


bc = _load_client()
CLEAN = "clean"


def _out(key: str, value: str) -> None:
    path = os.environ.get("GITHUB_OUTPUT", "")
    if path:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write("%s=%s\n" % (key, value))


def _mask(value: str) -> None:
    """One `::add-mask::` per line. A workflow command ends at a newline, so masking a multi-line value whole would print its second line in clear text."""
    for piece in value.splitlines():
        if piece.strip():
            print("::add-mask::%s" % piece)


def _fail(message: str, kind: str) -> int:
    print("::error title=bao-secrets (%s)::%s" % (kind, message))
    _out("class", kind)
    return 1


def _delays() -> tuple[float, ...]:
    raw = os.environ.get("BAO_RETRY_DELAYS", "")
    if not raw:
        return bc.RETRY_DELAYS_S
    return tuple(float(x) for x in raw.split(",") if x.strip())


def resolve(requested: str, doc: dict) -> list[tuple[str, str, str]]:
    """`(name, env_name, path)` per request line. Raises bc.BaoError(wiring) naming the first bad line or unmapped name."""
    table = doc.get("secrets")
    if not isinstance(table, dict):
        table = {}
    out: list[tuple[str, str, str]] = []
    unmapped: list[str] = []
    for raw in requested.splitlines():
        try:
            parsed = bc.parse_line(raw)
        except ValueError as exc:
            raise bc.BaoError(str(exc), bc.WIRING) from None
        if parsed is None:
            continue
        name, env_name = parsed
        path = table.get(name)
        if not isinstance(path, str) or not path:
            unmapped.append(name)
            continue
        out.append((name, env_name, path))
    if unmapped:
        msg = (
            "not in .ci/config/bao-secret-map.json: %s. Classify each name in that map's `classes` block, one line in the `admin`, `archive`, `bin` or `local` list, then run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write`; a name a CI job requests is placed by the job's environment once it is a Bitwarden name, and belongs in no list."
            % ", ".join(unmapped)
        )
        raise bc.BaoError(msg, bc.WIRING)
    if not out:
        raise bc.BaoError(
            "no secrets requested -- a fetch that fetches nothing is a wiring mistake", bc.WIRING
        )
    return out


def obtain_token(addr: str, kw: dict) -> str:
    role = os.environ.get("BAO_ROLE", "").strip()
    given = os.environ.get("BAO_INPUT_TOKEN", "").strip()
    if bool(role) == bool(given):
        msg = "pass exactly one of `role` or `token` (role: OIDC login on auth/gha; token: the pull-request path's BAO_PR_TOKEN)"
        raise bc.BaoError(msg, bc.WIRING)
    if given:
        _mask(given)
        return given
    url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    req_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "")
    if not url or not req_token:
        msg = (
            "role '%s' needs the job's `permissions: id-token: write`; the runner set no OIDC request URL. A pull-request job never gets it: use `token: ${{ secrets.BAO_PR_TOKEN }}` there."
            % role
        )
        raise bc.BaoError(msg, bc.WIRING)
    _mask(req_token)
    jwt = bc.oidc_jwt(url, req_token, bc.AUDIENCE, **kw)
    _mask(jwt)
    token = bc.jwt_login(addr, role, jwt, **kw)
    _mask(token)
    return token


def _heredoc(env_name: str, value: str) -> str:
    while True:
        delim = "BAO_EOF_%s" % secrets.token_hex(8)
        if delim not in value:
            return "%s<<%s\n%s\n%s\n" % (env_name, delim, value, delim)


def main() -> int:
    map_path = os.environ.get("MAP", "")
    addr = os.environ.get("BAO_ADDR", "") or bc.DEFAULT_ADDR
    try:
        kw = {"delays": _delays()}
    except ValueError:
        return _fail("BAO_RETRY_DELAYS is not a comma-separated list of seconds", bc.WIRING)
    try:
        if not os.path.isfile(map_path):
            raise bc.BaoError("bao-secret-map.json not found at %s" % map_path, bc.WIRING)
        with open(map_path, encoding="utf-8") as fh:
            doc = json.load(fh)
        wanted = resolve(os.environ.get("REQUESTED", ""), doc)
        field = str(doc.get("field") or bc.DEFAULT_FIELD)
        mounts = tuple(doc.get("mounts") or bc.DEFAULT_MOUNTS)
        token = obtain_token(addr, kw)
        values: list[tuple[str, str]] = []
        for name, env_name, path in wanted:
            try:
                value = bc.kv_read(addr, token, path, field=field, mounts=mounts, **kw)
            except bc.BaoError as exc:
                exc.args = ("%s (%s): %s" % (name, path, exc),)
                raise
            if value == "":
                raise bc.BaoError(
                    "%s (%s) is stored EMPTY; an empty value ships a broken feature that still returns 200"
                    % (name, path),
                    bc.ABSENT,
                )
            _mask(value)
            values.append((env_name, value))
    except bc.BaoError as exc:
        text = str(exc)
        if exc.kind == bc.TRANSIENT:
            text += ". This is an OpenBao outage or a network failure, not a credential problem: re-run the job, nothing needs rotating."
        return _fail(text, exc.kind)
    except (OSError, ValueError) as exc:
        return _fail("cannot read the map at %s (%s)" % (map_path, type(exc).__name__), bc.WIRING)
    with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as fh:
        for env_name, value in values:
            fh.write(_heredoc(env_name, value))
    print("bao-secrets: exported %d secret(s) from %s" % (len(values), addr))
    _out("class", CLEAN)
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""The one OpenBao HTTP client: KV v2 reads and writes, the GitHub OIDC login, retries, and the failure classes.

Standard library only, because callers of the composite action sparse-check-out only `.github/actions` and `.ci/config`, so `.ci/rediacc_ci` is not guaranteed to exist. `rediacc_ci.core.bao_env` loads this same file by path for the local verbs, so the action and the workstation speak to OpenBao through one implementation.

NOTHING HERE PRINTS. A value leaves only as a return value; an error carries the HTTP status, the OpenBao `errors` strings (which name a policy or a path, never a stored value) and the request path, and never a request or response body.

THE TRANSPORT IS `http.client`, with the scheme decided here: https to any host, plain http only to a loopback host (the test fakes). A token never travels in clear text to a remote address.

FAILURE CLASSES (`BaoError.kind`):
  transient   a connection failure, a timeout, a 429 or a 5xx, after every retry;
  credential  401 or 403: the token or the OIDC role does not admit this read;
  absent      404 on a KV read, or the entry holds no `field`: the name is not stored;
  wiring      anything else: a malformed answer or path, a 400 from a bad role or audience.
"""

from __future__ import annotations

import http.client
import json
import re
import socket
import time
import urllib.parse
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

DEFAULT_ADDR = "https://bao.rediacc.io"
AUDIENCE = "https://bao.rediacc.io"
JWT_MOUNT = "gha"
DEFAULT_FIELD = "value"
DEFAULT_MOUNTS = ("ci", "admin", "enterprise")
RETRY_DELAYS_S = (1.0, 2.0, 4.0, 8.0)
TIMEOUT_S = 30
LOOPBACK_HOSTS = ("127.0.0.1", "localhost", "::1")

TRANSIENT = "transient"
CREDENTIAL = "credential"
ABSENT = "absent"
WIRING = "wiring"

# The request grammar, the same one `.github/actions/bws-secrets/resolve.py` reads, so a `secrets:` block moves between the two actions unchanged.
NAME_RE = re.compile(r"[A-Za-z0-9_.=:-]+")
ENV_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
# One KV path segment. The mount list decides where the mount ends; this only keeps a path from carrying `..`, a query or a space.
SEGMENT_RE = re.compile(r"[A-Za-z0-9_.-]+")


class BaoError(Exception):
    """A refused or failed OpenBao call; `kind` is one of the four classes above."""

    def __init__(self, message: str, kind: str) -> None:
        super().__init__(message)
        self.kind = kind


def parse_line(raw: str) -> tuple[str, str] | None:
    """`(name, env_name)` for one `NAME` or `NAME > ENV_NAME` line, None for a blank or comment line. Raises ValueError when malformed."""
    line = raw.split("#", 1)[0].strip()
    if not line:
        return None
    name, sep, rest = line.partition(">")
    name = name.rstrip()
    env_name = rest.lstrip() if sep else name
    if not (NAME_RE.fullmatch(name) and ENV_RE.fullmatch(env_name)):
        msg = "malformed secrets line: '%s' (want NAME or NAME > ENV_NAME)" % raw.strip()
        raise ValueError(msg)
    return name, env_name


def split_path(path: str, mounts: Sequence[str] = DEFAULT_MOUNTS) -> tuple[str, str]:
    """`(mount, rest)` for a KV path, by the longest mount that prefixes it. Raises BaoError(wiring) for a path no mount holds."""
    segments = path.split("/")
    if not all(SEGMENT_RE.fullmatch(s) and s not in (".", "..") for s in segments):
        raise BaoError("malformed KV path '%s'" % path, WIRING)
    for mount in sorted(mounts, key=len, reverse=True):
        if path.startswith(mount + "/") and len(path) > len(mount) + 1:
            return mount, path[len(mount) + 1 :]
    raise BaoError(
        "KV path '%s' is under none of the mounts %s" % (path, ", ".join(mounts)), WIRING
    )


def _connection(url: str, timeout: float) -> tuple[http.client.HTTPConnection, str]:
    """The connection and the request target for `url`. Raises BaoError(wiring) for a scheme this client refuses."""
    parts = urllib.parse.urlsplit(url)
    host = parts.hostname or ""
    target = parts.path or "/"
    if parts.query:
        target += "?" + parts.query
    if parts.scheme == "https" and host:
        return http.client.HTTPSConnection(host, parts.port, timeout=timeout), target
    if parts.scheme == "http" and host in LOOPBACK_HOSTS:
        return http.client.HTTPConnection(host, parts.port, timeout=timeout), target
    msg = "refusing %s://%s: https only (plain http only to a loopback host)" % (parts.scheme, host)
    raise BaoError(msg, WIRING)


def _errors_text(raw: bytes) -> str:
    try:
        doc = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return ""
    errors = doc.get("errors") if isinstance(doc, dict) else None
    if not isinstance(errors, list):
        return ""
    return "; ".join(str(e) for e in errors)[:200]


def request(
    method: str,
    url: str,
    *,
    token: str = "",
    body: dict | None = None,
    headers: dict | None = None,
    what: str = "",
    sleep: Callable[[float], None] = time.sleep,
    delays: Sequence[float] = RETRY_DELAYS_S,
    timeout: float = TIMEOUT_S,
) -> dict:
    """One JSON call with retries on the transient class. Returns the decoded answer ({} for an empty body). Raises BaoError."""
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Accept": "application/json"}
    if data is not None:
        hdrs["Content-Type"] = "application/json"
    if token:
        hdrs["X-Vault-Token"] = token
    hdrs.update(headers or {})
    label = what or urllib.parse.urlsplit(url).path
    last = ""
    for attempt in range(len(delays) + 1):
        if attempt:
            sleep(delays[attempt - 1])
        conn, target = _connection(url, timeout)
        try:
            conn.request(method, target, body=data, headers=hdrs)
            resp = conn.getresponse()
            status, raw = resp.status, resp.read()
        except (TimeoutError, socket.gaierror, http.client.HTTPException, OSError) as exc:
            last = "%s %s: connection failed (%s)" % (method, label, type(exc).__name__)
            continue
        finally:
            conn.close()
        if status >= 300:
            detail = _errors_text(raw)
            text = "%s %s: HTTP %d%s" % (
                method,
                label,
                status,
                (" (%s)" % detail) if detail else "",
            )
            if status == 429 or 500 <= status <= 599:
                last = text
                continue
            if status in (401, 403):
                raise BaoError(text, CREDENTIAL)
            if status == 404:
                raise BaoError(text, ABSENT)
            raise BaoError(text, WIRING)
        if not raw.strip():
            return {}
        try:
            doc = json.loads(raw.decode("utf-8"))
        except ValueError:
            raise BaoError("%s %s: the answer is not JSON" % (method, label), WIRING) from None
        if not isinstance(doc, dict):
            raise BaoError("%s %s: the answer is not a JSON object" % (method, label), WIRING)
        return doc
    raise BaoError("%s, still failing after %d attempt(s)" % (last, len(delays) + 1), TRANSIENT)


def _data(doc: dict) -> dict:
    inner = doc.get("data")
    return inner if isinstance(inner, dict) else {}


def kv_read(
    addr: str,
    token: str,
    path: str,
    *,
    field: str = DEFAULT_FIELD,
    mounts: Sequence[str] = DEFAULT_MOUNTS,
    **kw,
) -> str:
    """The `field` of the latest version of the KV v2 entry at `path`. Raises BaoError(absent) when the entry or the field is missing."""
    mount, rest = split_path(path, mounts)
    url = "%s/v1/%s/data/%s" % (addr.rstrip("/"), mount, rest)
    data = _data(_data(request("GET", url, token=token, what=path, **kw)))
    if field not in data:
        raise BaoError("%s holds no '%s' field" % (path, field), ABSENT)
    value = data[field]
    if not isinstance(value, str):
        raise BaoError("%s field '%s' is not a string" % (path, field), WIRING)
    return value


def kv_write(
    addr: str,
    token: str,
    path: str,
    value: str,
    *,
    field: str = DEFAULT_FIELD,
    mounts: Sequence[str] = DEFAULT_MOUNTS,
    **kw,
) -> int:
    """Write `value` as the new version of `path`; returns the version OpenBao assigned (0 when it names none)."""
    mount, rest = split_path(path, mounts)
    url = "%s/v1/%s/data/%s" % (addr.rstrip("/"), mount, rest)
    doc = request("POST", url, token=token, body={"data": {field: value}}, what=path, **kw)
    version = _data(doc).get("version")
    return version if isinstance(version, int) else 0


def oidc_jwt(request_url: str, request_token: str, audience: str = AUDIENCE, **kw) -> str:
    """The GitHub Actions OIDC token for `audience` (needs `id-token: write`, which sets both inputs)."""
    sep = "&" if "?" in request_url else "?"
    url = "%s%saudience=%s" % (request_url, sep, urllib.parse.quote(audience, safe=""))
    auth = {"Authorization": "bearer %s" % request_token}
    doc = request("GET", url, headers=auth, what="GitHub OIDC token", **kw)
    jwt = doc.get("value")
    if not isinstance(jwt, str) or not jwt:
        raise BaoError("the GitHub OIDC endpoint returned no token", WIRING)
    return jwt


def jwt_login(addr: str, role: str, jwt: str, *, mount: str = JWT_MOUNT, **kw) -> str:
    """A client token from `auth/<mount>/login` for `role`."""
    url = "%s/v1/auth/%s/login" % (addr.rstrip("/"), mount)
    what = "auth/%s/login role=%s" % (mount, role)
    doc = request("POST", url, body={"role": role, "jwt": jwt}, what=what, **kw)
    auth = doc.get("auth")
    token = auth.get("client_token") if isinstance(auth, dict) else None
    if not isinstance(token, str) or not token:
        raise BaoError("%s returned no client token" % what, WIRING)
    return token

"""The OpenBao fetch, driven for real: `.github/actions/bao-secrets/fetch.py` (the composite action's one step) and `rediacc_ci.core.bao_env` (the local verbs), both against a loopback fake of OpenBao's HTTP API and of GitHub's OIDC token endpoint.

WHAT IS PINNED. The action resolves names through the map before any network call and fails naming an unmapped name; it logs in with the OIDC token for audience https://bao.rediacc.io, or uses a handed token, never both; it masks every value and the token, writes values only to GITHUB_ENV, never to stdout outside an `::add-mask::` command; a connection failure or a 5xx is retried and, when it persists, classed `transient`. The local verbs refuse a token or a value on argv, read a token only from a 0600 file, and never print a value.
"""

from __future__ import annotations

import io
import json
import os
import re
import stat
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlsplit

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.well_known import BAO_ORIGIN

if TYPE_CHECKING:
    from pathlib import Path

ROOT = paths.repo_root()
ACTION_DIR = ROOT / ".github" / "actions" / "bao-secrets"
FETCH = ACTION_DIR / "fetch.py"
VALUE = "SENTINEL-BAO-VALUE-5f1c0e"
MULTI = "line-one-SENTINEL\nline-two-SENTINEL"
TOKEN = "hvs.SENTINELTOKENabcdefghijklmnopqrstuv"
REQ_TOKEN = "gh-request-token-SENTINEL"
JWT = "eyJ.SENTINEL-JWT.sig"


class FakeBao:
    """OpenBao's KV v2 and JWT login, and GitHub's OIDC endpoint, on one loopback port."""

    def __init__(self) -> None:
        self.store: dict[str, str] = {}
        self.tokens = {TOKEN}
        self.fail_next = 0
        self.fail_status = 503
        self.log: list[dict] = []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args) -> None:
                return

            def _send(self, status: int, doc: dict | None = None) -> None:
                raw = json.dumps(doc).encode() if doc is not None else b""
                self.send_response(status)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def _handle(self, method: str) -> None:
                length = int(self.headers.get("Content-Length") or 0)
                body: Any = json.loads(self.rfile.read(length)) if length else None
                parts = urlsplit(self.path)
                fake.log.append(
                    {
                        "method": method,
                        "path": self.path,
                        "headers": dict(self.headers),
                        "body": body,
                    }
                )
                if fake.fail_next:
                    fake.fail_next -= 1
                    self._send(fake.fail_status, {"errors": ["fake outage"]})
                    return
                if parts.path == "/oidc":
                    if self.headers.get("Authorization") != "bearer %s" % REQ_TOKEN:
                        self._send(401)
                        return
                    self._send(
                        200,
                        {"value": JWT, "audience": parse_qs(parts.query).get("audience", [""])[0]},
                    )
                    return
                if parts.path == "/v1/auth/gha/login":
                    if body.get("jwt") != JWT or body.get("role") not in ("release", "pr-minter"):
                        self._send(400, {"errors": ["invalid role or jwt"]})
                        return
                    self._send(200, {"auth": {"client_token": TOKEN}})
                    return
                if self.headers.get("X-Vault-Token") not in fake.tokens:
                    self._send(403, {"errors": ["permission denied"]})
                    return
                segs = parts.path.split("/")
                # /v1/<mount>/data/<rest>
                if len(segs) < 5 or segs[3] != "data":
                    self._send(404, {"errors": []})
                    return
                kv = "%s/%s" % (segs[2], "/".join(segs[4:]))
                if method == "GET":
                    if kv not in fake.store:
                        self._send(404, {"errors": []})
                        return
                    self._send(
                        200,
                        {"data": {"data": {"value": fake.store[kv]}, "metadata": {"version": 1}}},
                    )
                    return
                fake.store[kv] = body["data"]["value"]
                self._send(200, {"data": {"version": 2}})

            def do_GET(self) -> None:
                self._handle("GET")

            def do_POST(self) -> None:
                self._handle("POST")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.addr = "http://127.0.0.1:%d" % self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def close(self) -> None:
        if self.thread.is_alive():
            self.server.shutdown()
            self.server.server_close()
            self.thread.join()


@pytest.fixture
def bao():
    fake = FakeBao()
    yield fake
    fake.close()


# The access blocks bao_env reads to choose a token kind: the release token reads ci/main/ and one exact admin path, the admin token reads admin/.
ACCESS = {
    "scopes": {
        "ci/pr-safe/": {"read": ["pr-safe", "local-release", "local-admin"]},
        "ci/main/": {"read": ["main", "local-release"]},
        "admin/": {"read": ["local-admin"]},
    },
    "grants": [{"path": "admin/SHARED_ADMIN", "read": ["local-release"]}],
    "local_tokens": {
        "release": {"file": "bao-release-token", "policy": "local-release"},
        "admin": {"file": "bao-admin-token", "policy": "local-admin"},
        "pr": {"file": "bao-pr-token", "policy": "pr-safe"},
    },
}


def _map(tmp: Path, secrets: dict[str, str]) -> Path:
    path = tmp / "bao-secret-map.json"
    path.write_text(
        json.dumps(
            {
                "addr": BAO_ORIGIN,
                "field": "value",
                "mounts": ["ci", "admin", "enterprise"],
                **ACCESS,
                "secrets": secrets,
            }
        ),
        encoding="utf-8",
    )
    return path


def _run_action(
    tmp: Path, bao: FakeBao, requested: str, **extra: str
) -> tuple[subprocess.CompletedProcess, str, str]:
    genv = tmp / "github_env"
    gout = tmp / "github_output"
    genv.write_text("")
    gout.write_text("")
    env = {
        "PATH": os.environ.get("PATH", ""),
        "REQUESTED": requested,
        "MAP": str(
            _map(
                tmp,
                {
                    "A_NAME": "ci/main/A_NAME",
                    "MULTI": "ci/main/MULTI",
                    "GONE": "ci/main/GONE",
                    "PR_NAME": "ci/pr-safe/PR_NAME",
                },
            )
        ),
        "BAO_ADDR": bao.addr,
        "BAO_RETRY_DELAYS": "0,0",
        "GITHUB_ENV": str(genv),
        "GITHUB_OUTPUT": str(gout),
    }
    env.update(extra)
    proc = subprocess.run(
        [sys.executable, "-I", str(FETCH)],
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return proc, genv.read_text(), gout.read_text()


def _leaks(text: str, secret: str) -> list[str]:
    """Every stdout or stderr line carrying any line of `secret` that is not an add-mask command."""
    pieces = [p for p in secret.split("\n") if p]
    return [
        ln
        for ln in text.splitlines()
        if any(p in ln for p in pieces) and not ln.startswith("::add-mask::")
    ]


def test_action_token_reads_masks_and_exports(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    bao.store["ci/main/MULTI"] = MULTI
    proc, genv, gout = _run_action(
        tmp_path, bao, "A_NAME > OUT_A\nMULTI  # comment\n", BAO_INPUT_TOKEN=TOKEN
    )
    assert proc.returncode == 0, proc.stderr + proc.stdout
    for secret in (VALUE, MULTI, TOKEN):
        assert _leaks(proc.stdout + proc.stderr, secret) == [], secret
    masks = [ln for ln in proc.stdout.splitlines() if ln.startswith("::add-mask::")]
    assert "::add-mask::%s" % VALUE in masks
    assert "::add-mask::%s" % TOKEN in masks
    assert "::add-mask::line-one-SENTINEL" in masks
    assert "::add-mask::line-two-SENTINEL" in masks
    assert "OUT_A<<" in genv
    assert VALUE in genv
    assert "MULTI<<" in genv
    assert MULTI in genv
    assert "class=clean" in gout
    reads = [e for e in bao.log if e["method"] == "GET"]
    assert {e["path"] for e in reads} == {"/v1/ci/data/main/A_NAME", "/v1/ci/data/main/MULTI"}
    assert all(TOKEN not in e["path"] for e in bao.log)


def test_action_unmapped_name_fails_before_any_call(tmp_path, bao):
    proc, genv, _ = _run_action(tmp_path, bao, "A_NAME\nNOT_IN_MAP\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "NOT_IN_MAP" in proc.stdout
    assert "::error" in proc.stdout
    assert bao.log == []
    assert genv == ""


def test_action_absent_value_names_the_name_and_path(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    proc, genv, gout = _run_action(tmp_path, bao, "A_NAME\nGONE\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "GONE" in proc.stdout
    assert "ci/main/GONE" in proc.stdout
    assert "class=absent" in gout
    assert genv == "", "a partial export would hand later steps half a job's secrets"


def test_action_transient_is_retried_then_classed(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    bao.fail_next = 2
    proc, genv, _ = _run_action(tmp_path, bao, "A_NAME\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 0, proc.stdout
    assert VALUE in genv
    bao.fail_next = 99
    proc, _genv, gout = _run_action(tmp_path, bao, "A_NAME\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "class=transient" in gout
    assert "3 attempt(s)" in proc.stdout


def test_action_connection_refused_is_transient(tmp_path, bao):
    bao.close()
    proc, _genv, gout = _run_action(tmp_path, bao, "A_NAME\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "class=transient" in gout
    assert "connection failed" in proc.stdout


def test_action_credential_failure_is_classed(tmp_path, bao):
    proc, _genv, gout = _run_action(
        tmp_path, bao, "A_NAME\n", BAO_INPUT_TOKEN="hvs.wrongwrongwrongwrongwrong"
    )
    assert proc.returncode == 1
    assert "class=credential" in gout
    assert "wrongwrong" not in proc.stdout.replace("::add-mask::hvs.wrongwrongwrongwrongwrong", "")


def test_action_role_logs_in_with_the_audience(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    proc, genv, _ = _run_action(
        tmp_path,
        bao,
        "A_NAME\n",
        BAO_ROLE="release",
        ACTIONS_ID_TOKEN_REQUEST_URL=bao.addr + "/oidc?api-version=2.0",
        ACTIONS_ID_TOKEN_REQUEST_TOKEN=REQ_TOKEN,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert VALUE in genv
    oidc = next(e for e in bao.log if e["path"].startswith("/oidc"))
    assert parse_qs(urlsplit(oidc["path"]).query)["audience"] == [BAO_ORIGIN]
    login = next(e for e in bao.log if e["path"] == "/v1/auth/gha/login")
    assert login["body"] == {"role": "release", "jwt": JWT}
    for secret in (JWT, TOKEN, VALUE):
        assert _leaks(proc.stdout + proc.stderr, secret) == []
    assert "::add-mask::%s" % JWT in proc.stdout


@pytest.mark.parametrize(
    ("extra", "needle"),
    [
        ({}, "exactly one of `role` or `token`"),
        ({"BAO_ROLE": "release", "BAO_INPUT_TOKEN": TOKEN}, "exactly one of `role` or `token`"),
        ({"BAO_ROLE": "release"}, "id-token: write"),
    ],
)
def test_action_credential_wiring_refusals(tmp_path, bao, extra, needle):
    proc, _genv, _gout = _run_action(tmp_path, bao, "A_NAME\n", **extra)
    assert proc.returncode == 1
    assert needle in proc.stdout
    assert bao.log == []


def test_action_malformed_and_empty_requests(tmp_path, bao):
    proc, _g, _o = _run_action(tmp_path, bao, "A NAME\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "malformed" in proc.stdout
    proc, _g, _o = _run_action(tmp_path, bao, "# nothing\n", BAO_INPUT_TOKEN=TOKEN)
    assert proc.returncode == 1
    assert "no secrets requested" in proc.stdout


def test_action_yml_contract():
    text = (ACTION_DIR / "action.yml").read_text(encoding="utf-8")
    for needle in ("secrets:", "role:", "token:", "addr:", BAO_ORIGIN, "fetch.py"):
        assert needle in text, needle
    assert "uses:" not in text.split("runs:", 1)[1], (
        "the actions allowlist admits no third-party action"
    )


def test_client_refuses_plain_http_to_a_remote_host():
    bao_client = bao_env.client()
    with pytest.raises(bao_client.BaoError) as err:
        bao_client.kv_read("http://bao.example.com", TOKEN, "ci/main/X")
    assert err.value.kind == "wiring"
    with pytest.raises(bao_client.BaoError):
        bao_client.split_path("ci/../admin/X")
    assert bao_client.split_path(
        "enterprise/acme/KEY", ("ci", "enterprise", "enterprise/acme")
    ) == ("enterprise/acme", "KEY")


# ---------------------------------------------------------------- bao_env


def _env_root(tmp: Path) -> tuple[Path, Path]:
    """A fixture repository root (map and secret-supply profiles) and a 0700 config directory holding the token files."""
    root = tmp / "repo"
    (root / ".ci" / "config").mkdir(parents=True)
    _map(
        root / ".ci" / "config",
        {
            "A_NAME": "ci/main/A_NAME",
            "B_NAME": "ci/main/B_NAME",
            "OPT_NAME": "ci/main/OPT_NAME",
            "ADMIN_ONLY": "admin/ADMIN_ONLY",
            "SHARED_ADMIN": "admin/SHARED_ADMIN",
            "OFF_LIMITS": "enterprise/acme/OFF_LIMITS",
        },
    )
    supply = {
        "consumers": {
            "demo": {"why": "fixture", "required": ["A_NAME > LOCAL_A"], "optional": ["OPT_NAME"]},
            "admin-demo": {
                "why": "fixture",
                "token_file": "bws-admin-token",
                "required": ["ADMIN_ONLY"],
                "optional": [],
            },
            "admin-unmapped": {
                "why": "fixture",
                "token_file": "bws-admin-token",
                "required": ["NOT_IN_MAP"],
                "optional": [],
            },
        }
    }
    (root / ".ci" / "config" / "secret-supply.json").write_text(
        json.dumps(supply), encoding="utf-8"
    )
    cfg = tmp / "xdg" / "rediacc"
    cfg.mkdir(parents=True)
    cfg.chmod(0o700)
    for kind, tok in (("release", TOKEN), ("admin", TOKEN)):
        f = cfg / ("bao-%s-token" % kind)
        f.write_text(tok + "\n")
        f.chmod(0o600)
    return root, cfg


def _bao_env(
    tmp: Path, bao: FakeBao, *argv: str, stdin: str = "", **extra: str
) -> subprocess.CompletedProcess:
    root, _cfg = (
        _env_root(tmp) if not (tmp / "repo").exists() else (tmp / "repo", tmp / "xdg" / "rediacc")
    )
    env = {
        "PATH": os.environ.get("PATH", ""),
        "PYTHONPATH": str(ROOT / ".ci"),
        "XDG_CONFIG_HOME": str(tmp / "xdg"),
        "HOME": str(tmp),
        "BAO_ENV_ROOT": str(root),
        "BAO_ACTION_DIR": str(ACTION_DIR),
        "BAO_ADDR": bao.addr,
        "BAO_RETRY_DELAYS": "0",
    }
    env.update(extra)
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.core.bao_env", *argv],
        env=env,
        input=stdin,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def test_env_refuses_a_token_on_argv(tmp_path, bao):
    for argv in (
        ("get", TOKEN),
        ("get", "A_NAME", "--token", "x"),
        ("get", "A_NAME", "--value=abc"),
        ("exec", "--profile", "demo", "--", "echo", TOKEN),
    ):
        proc = _bao_env(tmp_path, bao, *argv)
        assert proc.returncode == 2, argv
        assert TOKEN not in proc.stdout + proc.stderr
        assert "argv" in proc.stderr
    assert bao.log == []


def test_env_refuses_a_value_on_argv(tmp_path, bao):
    proc = _bao_env(tmp_path, bao, "store-from-env", "A_NAME > LOCAL_A", VALUE, LOCAL_A=VALUE)
    assert proc.returncode == 2
    assert VALUE not in proc.stdout + proc.stderr
    assert bao.log == []


def test_env_exec_binds_profile_values_into_the_child_only(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    out = tmp_path / "child.json"
    script = "import json,os,sys; json.dump({k: os.environ.get(k) for k in ('LOCAL_A','OPT_NAME')}, open(sys.argv[1],'w'))"
    proc = _bao_env(
        tmp_path, bao, "exec", "--profile", "demo", "--", sys.executable, "-c", script, str(out)
    )
    assert proc.returncode == 0, proc.stderr
    assert json.loads(out.read_text()) == {"LOCAL_A": VALUE, "OPT_NAME": None}
    assert VALUE not in proc.stdout + proc.stderr
    assert "OPT_NAME" in proc.stderr, "an absent optional name is named on stderr"


def test_env_exec_shell_wins_and_missing_required_refuses(tmp_path, bao):
    out = tmp_path / "child.txt"
    script = "import os,sys; open(sys.argv[1],'w').write(os.environ['LOCAL_A'])"
    proc = _bao_env(
        tmp_path,
        bao,
        "exec",
        "--profile",
        "demo",
        "--",
        sys.executable,
        "-c",
        script,
        str(out),
        LOCAL_A="from-shell",
    )
    assert proc.returncode == 0, proc.stderr
    assert out.read_text() == "from-shell"
    assert not [e for e in bao.log if e["method"] == "GET" and "A_NAME" in e["path"]]
    proc = _bao_env(tmp_path, bao, "exec", "--profile", "demo", "--", "true")
    assert proc.returncode == 1
    assert "A_NAME" in proc.stderr
    assert "ci/main/A_NAME" in proc.stderr


def test_env_admin_profile_reads_admin_paths_with_the_admin_token(tmp_path, bao):
    _env_root(tmp_path)
    admin = tmp_path / "xdg" / "rediacc" / "bao-admin-token"
    admin.write_text("hvs.ADMINTOKENabcdefghijklmnopqrstu\n")
    bao.tokens.add("hvs.ADMINTOKENabcdefghijklmnopqrstu")
    bao.store["admin/ADMIN_ONLY"] = VALUE
    proc = _bao_env(tmp_path, bao, "exec", "--profile", "admin-demo", "--", "true")
    assert proc.returncode == 0, proc.stderr
    get = next(e for e in bao.log if e["method"] == "GET")
    assert get["path"] == "/v1/admin/data/ADMIN_ONLY"
    assert get["headers"]["X-Vault-Token"] == "hvs.ADMINTOKENabcdefghijklmnopqrstu"


def test_env_token_file_mode_is_enforced(tmp_path, bao):
    _env_root(tmp_path)
    (tmp_path / "xdg" / "rediacc" / "bao-release-token").chmod(0o644)
    proc = _bao_env(tmp_path, bao, "get", "A_NAME")
    assert proc.returncode == 1
    assert "0644" in proc.stderr
    assert "chmod" in proc.stderr
    (tmp_path / "xdg" / "rediacc" / "bao-release-token").unlink()
    proc = _bao_env(tmp_path, bao, "get", "A_NAME")
    assert proc.returncode == 1
    assert "bao-release-token" in proc.stderr
    assert bao.log == []


def test_missing_names_what_the_map_lists_and_the_store_does_not_hold(tmp_path, bao):
    held = ("ci/main/A_NAME", "admin/ADMIN_ONLY", "admin/SHARED_ADMIN", "ci/main/OPT_NAME")
    bao.store.update(dict.fromkeys(held, VALUE))
    proc = _bao_env(tmp_path, bao, "missing")
    assert proc.returncode == 1
    assert proc.stdout.splitlines() == [
        "B_NAME ci/main/B_NAME absent",
        "OFF_LIMITS enterprise/acme/OFF_LIMITS not checked: no local token reads it",
        "1 of 5 mapped names have no value in OpenBao",
    ]
    assert VALUE not in proc.stdout + proc.stderr
    assert {e["method"] for e in bao.log} == {"GET"}
    # With every name held and readable it is green.
    bao.store["ci/main/B_NAME"] = VALUE
    path = tmp_path / "repo" / ".ci" / "config" / "bao-secret-map.json"
    doc = json.loads(path.read_text())
    del doc["secrets"]["OFF_LIMITS"]
    path.write_text(json.dumps(doc))
    proc = _bao_env(tmp_path, bao, "missing")
    assert (proc.returncode, proc.stdout) == (0, "0 of 5 mapped names have no value in OpenBao\n")


def test_env_get_reports_presence_and_writes_a_0600_file(tmp_path, bao):
    bao.store["ci/main/A_NAME"] = VALUE
    proc = _bao_env(tmp_path, bao, "get", "A_NAME")
    assert proc.returncode == 0, proc.stderr
    assert proc.stdout.strip() == "A_NAME ci/main/A_NAME present"
    target = tmp_path / "out" / "a.txt"
    target.parent.mkdir()
    proc = _bao_env(tmp_path, bao, "get", "A_NAME", "--to-file", str(target))
    assert proc.returncode == 0, proc.stderr
    assert target.read_text() == VALUE
    assert stat.S_IMODE(target.stat().st_mode) == 0o600
    assert VALUE not in proc.stdout + proc.stderr
    proc = _bao_env(tmp_path, bao, "get", "B_NAME")
    assert proc.returncode == 1
    assert "B_NAME ci/main/B_NAME absent" in proc.stdout
    proc = _bao_env(tmp_path, bao, "get", "NOT_MAPPED")
    assert proc.returncode == 1
    assert "NOT_MAPPED" in proc.stderr


# What the rotation tool sets for its child (private/account/scripts/rotation/consumers/openbao.ts).
ROTATION = {"REDIACC_BAO_SECOND_STORE_OF": "bitwarden-rotation"}


def _alone(tmp_path, *names):
    path = _env_root(tmp_path)[0] / ".ci" / "config" / "bao-secret-map.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc.setdefault("classes", {})["openbao_only"] = list(names)
    path.write_text(json.dumps(doc), encoding="utf-8")


def test_env_store_from_env_takes_only_names_openbao_holds_alone(tmp_path, bao):
    """A value of a shared name in OpenBao alone is undone by the next repair, which copies Bitwarden's older one."""
    _alone(tmp_path, "B_NAME")
    asks: tuple[tuple[tuple[str, ...], dict[str, str]], ...] = (
        (("A_NAME > LOCAL_A",), {}),
        (("B_NAME > LOCAL_A", "A_NAME > LOCAL_A"), {}),
        (("--stdin", "A_NAME"), {}),
        (("--stdin", "NEW_NAME", "--path", "ci/main/NEW_NAME"), {}),
        (("A_NAME > LOCAL_A",), {"REDIACC_BAO_SECOND_STORE_OF": "1"}),
    )
    for argv, extra in asks:
        proc = _bao_env(tmp_path, bao, "store-from-env", *argv, stdin=VALUE, LOCAL_A=VALUE, **extra)
        assert proc.returncode == 1, argv
        assert "is not a name OpenBao holds alone" in proc.stderr
        assert "rediacc_ci.core.bws_env store-from-env" in proc.stderr
        assert VALUE not in proc.stdout + proc.stderr
    assert bao.log == []
    # Nobody learns from the refusal how to get past it.
    assert "SECOND_STORE" not in proc.stderr
    # The name is one OpenBao holds alone; the path is another's.
    proc = _bao_env(
        tmp_path,
        bao,
        "store-from-env",
        "--stdin",
        "B_NAME",
        "--path",
        "ci/main/A_NAME",
        stdin=VALUE,
    )
    assert proc.returncode == 1
    assert "--path" in proc.stderr
    assert "SECOND_STORE" not in proc.stderr
    assert VALUE not in proc.stdout + proc.stderr
    assert bao.log == []
    proc = _bao_env(tmp_path, bao, "store-from-env", "B_NAME > LOCAL_A", LOCAL_A=VALUE)
    assert proc.returncode == 0, proc.stderr
    assert bao.store["ci/main/B_NAME"] == VALUE


def test_the_rotation_tool_says_who_it_is_in_these_words():
    text = (ROOT / "private/account/scripts/rotation/consumers/openbao.ts").read_text(
        encoding="utf-8"
    )
    for name in (bao_env.SECOND_STORE_ENV, bao_env.SECOND_STORE_OF):
        assert "= '%s';" % name in text


def test_env_store_from_env_writes_and_reads_back(tmp_path, bao):
    proc = _bao_env(tmp_path, bao, "store-from-env", "A_NAME > LOCAL_A", LOCAL_A=VALUE, **ROTATION)
    assert proc.returncode == 0, proc.stderr
    assert proc.stdout.strip() == "A_NAME ci/main/A_NAME match"
    assert bao.store["ci/main/A_NAME"] == VALUE
    post = next(e for e in bao.log if e["method"] == "POST")
    assert post["body"] == {"data": {"value": VALUE}}
    assert VALUE not in proc.stdout + proc.stderr
    proc = _bao_env(tmp_path, bao, "store-from-env", "A_NAME > UNSET_LOCAL", **ROTATION)
    assert proc.returncode == 1
    assert "UNSET_LOCAL" in proc.stderr


def test_env_store_from_env_stdin_writes_to_a_path(tmp_path, bao):
    proc = _bao_env(
        tmp_path, bao, "store-from-env", "--stdin", "B_NAME", stdin=VALUE + "\n", **ROTATION
    )
    assert proc.returncode == 0, proc.stderr
    assert bao.store["ci/main/B_NAME"] == VALUE
    proc = _bao_env(
        tmp_path,
        bao,
        "store-from-env",
        "--stdin",
        "NEW_NAME",
        "--path",
        "ci/main/NEW_NAME",
        stdin=VALUE,
        **ROTATION,
    )
    assert proc.returncode == 0, proc.stderr
    assert bao.store["ci/main/NEW_NAME"] == VALUE
    proc = _bao_env(tmp_path, bao, "store-from-env", "--stdin", "B_NAME", stdin="", **ROTATION)
    assert proc.returncode == 1
    assert "empty" in proc.stderr


ADMIN_TOKEN = "hvs.ADMINTOKENabcdefghijklmnopqrstu"


def _distinct_admin_token(tmp_path: Path, bao: FakeBao) -> None:
    _env_root(tmp_path)
    (tmp_path / "xdg" / "rediacc" / "bao-admin-token").write_text(ADMIN_TOKEN + "\n")
    bao.tokens.add(ADMIN_TOKEN)


def test_env_admin_profile_name_missing_from_the_map_is_refused(tmp_path, bao):
    """No `admin/<NAME>` guess any more: the map holds the admin set, so a name it lacks is refused before any read."""
    _distinct_admin_token(tmp_path, bao)
    bao.store["admin/NOT_IN_MAP"] = VALUE
    proc = _bao_env(tmp_path, bao, "exec", "--profile", "admin-unmapped", "--", "true")
    assert proc.returncode == 1
    assert "NOT_IN_MAP" in proc.stderr
    assert not [e for e in bao.log if e["method"] == "GET"]


def test_env_get_reads_a_granted_admin_path_with_the_release_token(tmp_path, bao):
    _distinct_admin_token(tmp_path, bao)
    bao.store["admin/SHARED_ADMIN"] = VALUE
    bao.store["admin/ADMIN_ONLY"] = VALUE
    assert _bao_env(tmp_path, bao, "get", "SHARED_ADMIN").returncode == 0
    assert _bao_env(tmp_path, bao, "get", "ADMIN_ONLY").returncode == 0
    used = {e["path"]: e["headers"]["X-Vault-Token"] for e in bao.log if e["method"] == "GET"}
    assert used["/v1/admin/data/SHARED_ADMIN"] == TOKEN, (
        "the release token's policy reads this exact path"
    )
    assert used["/v1/admin/data/ADMIN_ONLY"] == ADMIN_TOKEN, (
        "only the admin token's policy reads the rest of admin/"
    )


def test_env_get_refuses_a_path_no_local_token_reads(tmp_path, bao):
    _env_root(tmp_path)
    proc = _bao_env(tmp_path, bao, "get", "OFF_LIMITS")
    assert proc.returncode == 1
    assert "no local token's policy reads enterprise/acme/OFF_LIMITS" in proc.stderr
    assert bao.log == []


def test_policies_reading_matches_prefixes_and_exact_grants():
    assert bao_env.policies_reading(ACCESS, "ci/main/X") == {"main", "local-release"}
    assert bao_env.policies_reading(ACCESS, "admin/SHARED_ADMIN") == {
        "local-admin",
        "local-release",
    }
    assert bao_env.policies_reading(ACCESS, "admin/OTHER") == {"local-admin"}
    assert bao_env.policies_reading(ACCESS, "ci/deploy/X") == set()


CLASS_DOC = {
    "classes": {
        "admin": ["ADM"],
        "archive": ["ARC_B", "ARC_A"],
        "bin": ["OLD"],
        "local": ["LOC"],
        "reasons": {"ARC_A": "kept for later", "ARC_B": "reserved", "OLD": "retired"},
    },
    "secrets": {"ARC_A": "admin/archive/ARC_A", "OLD": "admin/bin/OLD", "ADM": "admin/ADM"},
}


def test_class_rows_name_class_path_and_reason_for_sealed_names_only():
    rows = bao_env.class_rows(CLASS_DOC, "archive")
    assert [(r["name"], r["path"], r["reason"]) for r in rows] == [
        ("ARC_A", "admin/archive/ARC_A", "kept for later"),
        ("ARC_B", "", "reserved"),
    ]
    assert [r["class"] for r in bao_env.class_rows(CLASS_DOC, "all")] == [
        "admin",
        "archive",
        "archive",
        "bin",
        "local",
    ]
    assert bao_env.class_rows(CLASS_DOC, "admin")[0]["reason"] == ""


def _classes(
    tmp_path: Path, *argv: str, doc: dict | None = CLASS_DOC
) -> subprocess.CompletedProcess:
    root = tmp_path / "repo"
    (root / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    if doc is not None:
        (root / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(doc))
    env = {
        "PATH": os.environ.get("PATH", ""),
        "PYTHONPATH": str(ROOT / ".ci"),
        "BAO_ENV_ROOT": str(root),
        "HOME": str(tmp_path),
        "BAO_ADDR": "http://127.0.0.1:1",
    }
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.core.bao_env", "classes", *argv],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )


def test_classes_verb_prints_reasons_from_the_map_with_no_token_and_no_network(tmp_path):
    proc = _classes(tmp_path, "archive")
    assert proc.returncode == 0, proc.stderr
    assert proc.stdout.splitlines() == [
        "archive ARC_A admin/archive/ARC_A  -- kept for later",
        "archive ARC_B (unplaced)  -- reserved",
    ]
    rows = json.loads(_classes(tmp_path, "bin", "--json").stdout)
    assert rows == [{"class": "bin", "name": "OLD", "path": "admin/bin/OLD", "reason": "retired"}]


def test_classes_verb_refuses_an_unknown_class_and_a_missing_map(tmp_path):
    assert _classes(tmp_path, "everything").returncode == 2
    missing = _classes(tmp_path / "x", "all", doc=None)
    assert missing.returncode == 1
    assert "cannot read" in missing.stderr


# ---------------------------------------------------------------- one setting, two stores

BWS_RELEASE, BWS_ADMIN = "bws-release-fixture", "bws-admin-fixture"

# Answers `bws secret list` per token, and leaves a line in `calls`, so a test can say that Bitwarden was not read.
FAKE_BWS = """#!/bin/bash
here="$(dirname "$0")"
echo call >> "$here/calls"
case "$BWS_ACCESS_TOKEN" in
  bws-release-fixture) cat "$here/release.json" ;;
  bws-admin-fixture) cat "$here/admin.json" ;;
  *) echo "Error: [401 Unauthorized]" >&2; exit 1 ;;
esac
"""

PROFILES: dict[str, dict] = {
    "req": {"required": ["A_NAME > LOCAL_A"], "optional": ["OPT_NAME"]},
    "opt": {"optional": ["OPT_NAME"]},
    "early": {"required": ["ADMIN_ONLY"]},
    "adm": {"token_file": "bws-admin-token", "required": ["ADMIN_ONLY"]},
    "adm-opt": {"token_file": "bws-admin-token", "optional": ["ADMIN_ONLY"]},
    "passes": {"token_file": "bws-admin-token", "required": ["ADMIN_ONLY"], "passes_token": True},
    "parked": {"required": ["__A_NAME > LOCAL_A"]},
}
PLACES = {
    "A_NAME": "ci/main/A_NAME",
    "OPT_NAME": "ci/main/OPT_NAME",
    "ADMIN_ONLY": "admin/ADMIN_ONLY",
}
HELD = {"A_NAME": "a-v", "OPT_NAME": "o-v", "ADMIN_ONLY": "adm-v"}


class Both:
    """One root whose profiles both stores can serve, each through its own fake with the same values."""

    def __init__(self, tmp: Path, bao: FakeBao, held: dict[str, str] | None = None) -> None:
        held = HELD if held is None else held
        self.bao, self.bin, self.cfg = bao, tmp / "bin", tmp / "xdg" / "rediacc"
        self.config = tmp / "repo" / ".ci" / "config"
        self.config.mkdir(parents=True)
        _map(self.config, PLACES)
        rows = {n: {"id": "1"} for n in PLACES}
        self._json("bws-secret-map.json", {"project": "p", "secrets": rows})
        consumers = {n: {"why": "fixture", **body} for n, body in PROFILES.items()}
        self._json("secret-supply.json", {"consumers": consumers})
        self.setting()
        self.bin.mkdir()
        listing = [{"key": n, "value": v} for n, v in held.items()]
        (self.bin / "admin.json").write_text(json.dumps(listing), encoding="utf-8")
        (self.bin / "release.json").write_text(json.dumps(listing), encoding="utf-8")
        (self.bin / "bws").write_text(FAKE_BWS, encoding="utf-8")
        (self.bin / "bws").chmod(0o755)
        bao.store.update({PLACES[n]: v for n, v in held.items()})
        bao.tokens = {TOKEN, ADMIN_TOKEN}
        self.cfg.mkdir(parents=True, mode=0o700)
        self.token("release", BWS_RELEASE, TOKEN)
        self.token("admin", BWS_ADMIN, ADMIN_TOKEN)
        self.env = {
            "PATH": os.environ["PATH"],
            "HOME": str(tmp),
            "XDG_CONFIG_HOME": str(tmp / "xdg"),
            "BWS_ENV_ROOT": str(tmp / "repo"),
            "BWS_BIN": str(self.bin / "bws"),
            "BAO_ENV_ROOT": str(tmp / "repo"),
            "BAO_ACTION_DIR": str(ACTION_DIR),
            "BAO_ADDR": bao.addr,
            "BAO_RETRY_DELAYS": "0",
        }

    def _json(self, name: str, body: object) -> None:
        (self.config / name).write_text(json.dumps(body), encoding="utf-8")

    def setting(self, store: object = "bitwarden", **exceptions: str) -> None:
        self._json("secret-store.json", {"store": store, "exceptions": exceptions})

    def files(self, kind: str) -> list[Path]:
        return [self.cfg / ("%s-%s-token" % (store, kind)) for store in ("bws", "bao")]

    def token(self, kind: str, bws: str, bao: str) -> None:
        for path, text in zip(self.files(kind), (bws, bao), strict=True):
            path.write_text(text + "\n", encoding="utf-8")
            path.chmod(0o600)

    def bws_read(self) -> bool:
        return (self.bin / "calls").exists()

    def hydrate(self, *names: str, **extra: str) -> tuple[dict[str, str], list[str], str]:
        err = io.StringIO()
        out, carried = bws_env.hydrate(list(names), {**self.env, **extra}, stderr=err)
        return out, carried, err.getvalue()


def _drop(*kinds: str):
    return lambda rig: [f.unlink() for kind in kinds for f in rig.files(kind)]


def _wide(rig: Both) -> None:
    for f in rig.files("release"):
        f.chmod(0o644)


# (case, profiles, what is changed first, what the shell holds already, held values, the names bound or None for a refusal)
CASES: list[tuple[str, list[str], Any, dict[str, str], dict[str, str], dict[str, str] | None]] = [
    ("everything held", ["req"], None, {}, HELD, {"LOCAL_A": "a-v", "OPT_NAME": "o-v"}),
    ("one profile twice", ["opt", "opt"], None, {}, HELD, {"OPT_NAME": "o-v"}),
    ("optional absent", ["req"], None, {}, {"A_NAME": "a-v"}, {"LOCAL_A": "a-v"}),
    ("optional empty", ["req"], None, {}, {**HELD, "OPT_NAME": ""}, {"LOCAL_A": "a-v"}),
    ("required absent", ["req"], None, {}, {"OPT_NAME": "o-v"}, None),
    ("required empty", ["req"], None, {}, {**HELD, "A_NAME": ""}, None),
    (
        "the shell wins",
        ["req"],
        None,
        {"LOCAL_A": "sh"},
        HELD,
        {"LOCAL_A": "sh", "OPT_NAME": "o-v"},
    ),
    ("loaded already", ["req"], _drop("release"), {"REDIACC_BWS_PROFILES": "req"}, HELD, {}),
    (
        "one of two loaded",
        ["req", "adm"],
        _drop("release"),
        {"REDIACC_BWS_PROFILES": "req"},
        HELD,
        {"ADMIN_ONLY": "adm-v"},
    ),
    ("no token, required", ["req"], _drop("release"), {}, HELD, None),
    ("no token, optional only", ["opt"], _drop("release"), {}, HELD, {}),
    (
        "no token, required set",
        ["req"],
        _drop("release"),
        {"LOCAL_A": "sh"},
        HELD,
        {"LOCAL_A": "sh"},
    ),
    ("empty token, required", ["req"], lambda r: r.token("release", "", ""), {}, HELD, None),
    ("empty token, optional only", ["opt"], lambda r: r.token("release", "", ""), {}, HELD, {}),
    ("wide token file", ["opt"], _wide, {}, HELD, None),
    ("refused token", ["opt"], lambda r: r.token("release", "old", "hvs.old"), {}, HELD, None),
    ("admin profile", ["adm"], _drop("release"), {}, HELD, {"ADMIN_ONLY": "adm-v"}),
    ("no admin token, required", ["adm"], _drop("admin"), {}, HELD, None),
    ("no admin token, optional", ["adm-opt"], _drop("admin"), {}, HELD, {}),
    ("empty admin token", ["adm-opt"], lambda r: r.token("admin", "", ""), {}, HELD, None),
    (
        "the admin profile takes a shared name",
        ["early", "adm"],
        _drop("release"),
        {},
        HELD,
        {"ADMIN_ONLY": "adm-v"},
    ),
    (
        "the child gets the bws token",
        ["passes"],
        None,
        {},
        HELD,
        {"ADMIN_ONLY": "adm-v", "BWS_ACCESS_TOKEN": BWS_RELEASE},
    ),
    ("no bws token to pass", ["passes"], _drop("release"), {}, HELD, None),
    ("unknown profile", ["nobody"], None, {}, HELD, None),
    ("parked name", ["parked"], None, {"LOCAL_A": "sh"}, HELD, None),
]


@pytest.mark.parametrize("store", ["bitwarden", "openbao"])
@pytest.mark.parametrize(
    ("names", "change", "shell", "held", "bound"), [c[1:] for c in CASES], ids=[c[0] for c in CASES]
)
def test_both_stores_answer_the_same_case_the_same_way(
    tmp_path, bao, store, names, change, shell, held, bound
):
    rig = Both(tmp_path, bao, held)
    rig.setting(store)
    if change:
        change(rig)
    if bound is None:
        with pytest.raises(bws_env.RefusalError) as refusal:
            rig.hydrate(*names, **shell)
        assert "\n".join(refusal.value.lines).strip()
        return
    out, carried, err = rig.hydrate(*names, **shell)
    given = {**rig.env, **shell}
    assert carried == list(dict.fromkeys(names))
    assert out["REDIACC_BWS_PROFILES"] == ",".join(carried)
    added = {k: v for k, v in out.items() if k != "REDIACC_BWS_PROFILES" and given.get(k) != v}
    assert added == {k: v for k, v in bound.items() if shell.get(k) != v}
    for value in HELD.values():
        assert value not in err


def test_the_direct_openbao_verb_takes_the_same_road(tmp_path, bao):
    """`bao_env.hydrate` reads OpenBao whatever the setting says, and answers in the shape `bws_env.hydrate` does."""
    rig = Both(tmp_path, bao)
    out, carried = bao_env.hydrate(["req"], rig.env, stderr=io.StringIO())
    assert (out["LOCAL_A"], carried) == ("a-v", ["req"])
    assert not rig.bws_read()
    _drop("release")(rig)
    with pytest.raises(bao_env.RefusalError):
        bao_env.hydrate(["req"], rig.env, stderr=io.StringIO())


def test_the_committed_setting_is_whole():
    doc = json.loads((ROOT / bws_env.STORE_REL).read_text(encoding="utf-8"))
    assert doc["store"] in bws_env.STORES
    assert set(doc["exceptions"]) <= set(bws_env.profiles({}))
    assert set(doc["exceptions"].values()) <= set(bws_env.STORES)


def test_the_setting_chooses_the_one_store_that_is_read_and_says_so(tmp_path, bao):
    rig = Both(tmp_path, bao)
    _out, _carried, err = rig.hydrate("req")
    assert rig.bws_read()
    assert bao.log == []
    assert [x for x in err.splitlines() if "secrets come from" in x] == [
        "rediacc_ci.core.bws_env: secrets come from bitwarden (.ci/config/secret-store.json)"
    ]
    (rig.bin / "calls").unlink()
    rig.setting("openbao")
    _out, _carried, err = rig.hydrate("req")
    assert not rig.bws_read()
    assert bao.log
    assert "secrets come from openbao (.ci/config/secret-store.json)" in err


def test_an_exception_moves_one_profile_and_the_override_moves_one_command(tmp_path, bao):
    rig = Both(tmp_path, bao)
    rig.setting("openbao", adm="bitwarden")
    rig.hydrate("adm")
    assert rig.bws_read()
    assert bao.log == []
    (rig.bin / "calls").unlink()
    _out, _carried, err = rig.hydrate("adm", REDIACC_PROFILE_STORE="openbao")
    assert not rig.bws_read()
    assert "secrets come from openbao (REDIACC_PROFILE_STORE)" in err


def test_profiles_of_two_stores_in_one_command_are_refused(tmp_path, bao):
    rig = Both(tmp_path, bao)
    rig.setting("openbao", adm="bitwarden")
    with pytest.raises(bws_env.RefusalError) as refusal:
        rig.hydrate("req", "adm")
    text = "\n".join(refusal.value.lines)
    assert "adm: bitwarden" in text
    assert "req: openbao" in text
    assert not rig.bws_read()
    assert bao.log == []
    # A profile the parent has loaded reads nothing, so it does not count.
    assert rig.hydrate("req", "adm", REDIACC_BWS_PROFILES="adm")[0]["LOCAL_A"] == "a-v"


def test_a_store_that_lacks_a_value_is_never_helped_by_the_other(tmp_path, bao):
    rig = Both(tmp_path, bao)
    rig.setting("openbao")
    del bao.store["ci/main/A_NAME"]
    with pytest.raises(bws_env.RefusalError):
        rig.hydrate("req")
    assert not rig.bws_read()
    bao.close()
    with pytest.raises(bws_env.RefusalError):
        rig.hydrate("opt")
    assert not rig.bws_read()


@pytest.mark.parametrize(
    ("text", "needle"),
    [
        (None, "secret-store.json"),
        ("{nope", "secret-store.json"),
        ("[]", "secret-store.json"),
        ("{}", "store"),
        ('{"store": "vault"}', "vault"),
        ('{"store": ["openbao"]}', "store"),
        ('{"store": "bitwarden", "exceptions": {"req": "both"}}', "both"),
        ('{"store": "bitwarden", "exceptions": {"rek": "openbao"}}', "rek"),
        ('{"store": "bitwarden", "exceptions": ["req"]}', "exceptions"),
        ('{"store": "bitwarden", "exeptions": {}}', "exeptions"),
    ],
)
def test_a_setting_nobody_can_follow_is_refused_and_nothing_is_read(tmp_path, bao, text, needle):
    rig = Both(tmp_path, bao)
    path = rig.config / "secret-store.json"
    path.unlink()
    if text is not None:
        path.write_text(text, encoding="utf-8")
    with pytest.raises(bws_env.RefusalError) as refusal:
        rig.hydrate("req")
    assert needle in "\n".join(refusal.value.lines)
    assert not rig.bws_read()
    assert bao.log == []


def test_an_unknown_override_is_refused(tmp_path, bao):
    rig = Both(tmp_path, bao)
    with pytest.raises(bws_env.RefusalError) as refusal:
        rig.hydrate("req", REDIACC_PROFILE_STORE="Bitwarden")
    assert "REDIACC_PROFILE_STORE" in "\n".join(refusal.value.lines)
    assert not rig.bws_read()


@pytest.mark.parametrize("store", ["bitwarden", "openbao"])
def test_load_follows_the_setting(tmp_path, bao, store):
    rig = Both(tmp_path, bao, {"A_NAME": "a-v", "OPT_NAME": ""})
    rig.setting(store)
    err = io.StringIO()
    asked = ["A_NAME > LOCAL_A", "OPT_NAME", "NOT_IN_MAP"]
    resolved, missing, rc = bws_env.load(asked, env=rig.env, stderr=err)
    assert (resolved, missing, rc) == ({"LOCAL_A": "a-v"}, ["OPT_NAME", "NOT_IN_MAP"], 1)
    assert "secrets come from %s" % store in err.getvalue()
    assert rig.bws_read() == (store == "bitwarden")
    assert bool(bao.log) == (store == "openbao")
    assert bws_env.load([], env=rig.env, stderr=err)[0] == {}
    _drop("release")(rig)
    with pytest.raises(bws_env.RefusalError):
        bws_env.load(asked, env=rig.env, stderr=err)


def test_the_names_verb_follows_the_exception_of_its_profile(tmp_path, bao, monkeypatch, capsys):
    rig = Both(tmp_path, bao)
    rig.setting("bitwarden", req="openbao")
    for name, value in rig.env.items():
        monkeypatch.setenv(name, value)
    assert bws_env.main(["names", "--profile", "req"]) == 0
    assert capsys.readouterr().out.split() == ["LOCAL_A"]
    assert not rig.bws_read()


def test_load_of_everything_asks_openbao_only_for_what_the_release_token_reads(tmp_path, bao):
    rig = Both(tmp_path, bao)
    rig.setting("openbao")
    resolved, missing, rc = bws_env.load(env=rig.env, stderr=io.StringIO())
    assert (resolved, missing, rc) == ({"A_NAME": "a-v", "OPT_NAME": "o-v"}, [], 0)
    # Asked for by name, a value that token cannot read is absent, as it is in Bitwarden's release project.
    assert bws_env.load(["ADMIN_ONLY"], env=rig.env, stderr=io.StringIO())[1] == ["ADMIN_ONLY"]
    assert not [e for e in bao.log if "ADMIN_ONLY" in e["path"]]


def test_a_refused_token_says_in_one_sentence_what_to_do(tmp_path, bao):
    rig = Both(tmp_path, bao)
    rig.setting("openbao")
    rig.token("release", BWS_RELEASE, "hvs.EXPIREDabcdefghijklmnopqrstu")
    proc = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", "req", "--", "true"],
        env={**rig.env, "PYTHONPATH": str(ROOT / ".ci")},
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 1, proc.stderr
    assert "Traceback" not in proc.stderr
    said = [x for x in proc.stderr.splitlines() if "refused the token" in x]
    assert len(said) == 1, proc.stderr
    assert str(rig.files("release")[1]) in said[0]
    assert "scripts/dev/bao-rotate.py --kind release" in said[0]
    # A dead token cannot renew itself, so the sentence also names the way that makes another one.
    section, page = re.findall(r"see '([^']+)' in (docs/\S+\.md)", said[0])[0]
    assert "\n## %s\n" % section in (ROOT / page).read_text(encoding="utf-8")
    assert "EXPIRED" not in proc.stderr


def test_the_first_refusal_ends_a_read_of_many_names(monkeypatch):
    """Each name of an unresponsive server waits through its own retries, so a large profile took many minutes to fail."""
    asked: list[str] = []

    def dead(_doc, _token, path, **_kw):
        asked.append(path)
        time.sleep(0.05)
        raise bao_env.RefusalError("no answer")

    monkeypatch.setattr(bao_env, "read_value", dead)
    names = ["N%d" % i for i in range(60)]
    doc = {"secrets": {n: "ci/deploy/" + n for n in names}}
    with pytest.raises(bao_env.RefusalError, match="no answer"):
        bao_env.read_values(doc, "", "release", names)
    assert len(asked) <= 8, "only the requests already under way were made"


def test_no_test_reads_the_real_openbao_token():
    """The guard of conftest.py: a test that forgets its scratch directory is refused before the token file is opened."""
    with pytest.raises(bws_env.RefusalError, match="no_real_bws_store"):
        bao_env.read_token("release", {"HOME": "/home/nobody-here"})


def test_a_child_of_a_test_finds_no_live_openbao():
    done = subprocess.run(
        [
            sys.executable,
            "-c",
            "from rediacc_ci.core import bao_env; print(bao_env.addr(bao_env.load_map()))",
        ],
        env={**os.environ, "PYTHONPATH": str(ROOT / ".ci")},
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.stdout.strip() == "http://127.0.0.1:9", done.stderr

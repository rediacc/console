"""rediacc_ci.ops.bao_pr_token: the BAO_PR_TOKEN minter against a fake GitHub OIDC endpoint, a fake OpenBao and a fake gh."""

import io
import subprocess
import urllib.error
from typing import Any, cast

import pytest

from rediacc_ci.ops import bao_pr_token as bpt

JWT = "jwt-value-must-be-masked"
MINTER = "minter-login-token"
PR_TOKEN = "hvs.pr-safe-token-on-stdin-only"
ENV = {
    "ACTIONS_ID_TOKEN_REQUEST_URL": "https://token.actions.example/oidc?api-version=2.0",
    "ACTIONS_ID_TOKEN_REQUEST_TOKEN": "runner-request-token",
    "GH_TOKEN": "app-token",
    "GH_REPO": "rediacc/console",
}


class Fake:
    """Records every call; answers the four endpoints the minter uses."""

    def __init__(self, granted=7200, revoke_error=None):
        self.calls = []
        self.granted = granted
        self.revoke_error = revoke_error
        self.gh = []
        self.gh_rc = 0

    def http(self, method, url, *, body=None, headers=None, what):
        self.calls.append((method, url, body, dict(headers or {})))
        if "token.actions.example" in url:
            return {"value": JWT}
        if url.endswith("/v1/auth/gha/login"):
            return {"auth": {"client_token": MINTER}}
        if "/v1/auth/token/create/" in url:
            return {
                "auth": {"client_token": PR_TOKEN, "lease_duration": self.granted, "orphan": True}
            }
        if url.endswith("/v1/auth/token/revoke-self"):
            if self.revoke_error:
                raise self.revoke_error
            return {}
        raise AssertionError("unexpected call %s %s (%s)" % (method, url, what))

    def run(self, argv, **kw):
        self.gh.append((argv, kw.get("input")))
        return subprocess.CompletedProcess(argv, self.gh_rc)


def _mint(fake, env=None):
    out = io.StringIO()
    line = bpt.mint(dict(ENV if env is None else env), http=fake.http, run=fake.run, out=out)
    return line, out.getvalue()


def test_mints_writes_on_stdin_and_revokes_the_login():
    fake = Fake()
    line, out = _mint(fake)
    assert line == "BAO_PR_TOKEN written: role pr-safe, 7200 s"
    oidc_url = fake.calls[0][1]
    assert oidc_url.startswith(ENV["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=")
    assert oidc_url.endswith("audience=https%3A%2F%2Fbao.rediacc.io")
    login = fake.calls[1]
    assert login[1] == "https://bao.rediacc.io/v1/auth/gha/login"
    assert login[2] == {"role": "pr-minter", "jwt": JWT}
    create = fake.calls[2]
    assert create[1] == "https://bao.rediacc.io/v1/auth/token/create/pr-safe"
    assert create[2] == {"ttl": "7200s"}
    assert create[3]["X-Vault-Token"] == MINTER
    assert fake.calls[3][1] == "https://bao.rediacc.io/v1/auth/token/revoke-self"
    [(argv, stdin)] = fake.gh
    assert argv == ["gh", "secret", "set", "BAO_PR_TOKEN", "--repo", "rediacc/console"]
    assert stdin == PR_TOKEN.encode()
    for value in (JWT, MINTER, PR_TOKEN):
        assert "::add-mask::" + value in out
    assert out.index("::add-mask::" + PR_TOKEN) >= 0


def test_a_clamped_ttl_writes_nothing_and_still_revokes():
    fake = Fake(granted=3600)
    with pytest.raises(bpt.MintError) as err:
        _mint(fake)
    assert err.value.code == 1
    assert "granted 3600 s, under the 7200 s requested" in str(err.value)
    assert fake.gh == []
    assert fake.calls[-1][1].endswith("/revoke-self")


def test_no_oidc_grant_refuses_before_any_call():
    fake = Fake()
    env = {k: v for k, v in ENV.items() if not k.startswith("ACTIONS_ID_TOKEN")}
    with pytest.raises(bpt.MintError) as err:
        _mint(fake, env)
    assert err.value.code == 2
    assert "id-token: write" in str(err.value)
    assert fake.calls == []


def test_gh_failure_is_a_refusal():
    fake = Fake()
    fake.gh_rc = 1
    with pytest.raises(bpt.MintError) as err:
        _mint(fake)
    assert err.value.code == 1
    assert "gh secret set BAO_PR_TOKEN exited 1" in str(err.value)


def test_a_failed_revoke_warns_without_failing_the_write():
    fake = Fake(revoke_error=bpt.MintError("revoke failed: HTTP 503", 2))
    line, out = _mint(fake)
    assert line.startswith("BAO_PR_TOKEN written")
    assert "::warning::revoke failed: HTTP 503" in out


class _Resp:
    def __init__(self, raw):
        self.raw = raw

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        return False

    def read(self):
        return self.raw


def _http_error(code):
    return urllib.error.HTTPError(
        "https://bao.rediacc.io/v1/x", code, "err", cast("Any", None), None
    )


def _opener(answers):
    def opener(_req, timeout):
        assert timeout == 20
        nxt = answers.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    return opener


def test_call_retries_a_5xx_and_a_429_then_returns():
    sleeps: list[Any] = []
    opener = _opener([_http_error(503), _http_error(429), _Resp(b'{"ok": true}')])
    assert bpt.call(
        "GET", "https://bao.rediacc.io/v1/x", what="probe", opener=opener, sleep=sleeps.append
    ) == {"ok": True}
    assert sleeps == [1.0, 2.0]


def test_call_does_not_retry_a_4xx_and_names_no_body():
    sleeps: list[Any] = []
    opener = _opener([_http_error(403)])
    with pytest.raises(bpt.MintError) as err:
        bpt.call(
            "POST",
            "https://bao.rediacc.io/v1/x",
            body={"jwt": JWT},
            what="login",
            opener=opener,
            sleep=sleeps.append,
        )
    assert err.value.code == 1
    assert str(err.value) == "login failed: HTTP 403"
    assert sleeps == []


def test_call_outage_after_retries_is_code_2():
    sleeps: list[Any] = []
    opener = _opener([urllib.error.URLError("down")] * (len(bpt.DELAYS) + 1))
    with pytest.raises(bpt.MintError) as err:
        bpt.call(
            "GET", "https://bao.rediacc.io/v1/x", what="probe", opener=opener, sleep=sleeps.append
        )
    assert err.value.code == 2
    assert sleeps == list(bpt.DELAYS)


def test_call_refuses_a_non_https_url_without_a_request():
    opener = _opener([])
    with pytest.raises(bpt.MintError) as err:
        bpt.call("GET", "file:///etc/passwd", what="probe", opener=opener, sleep=lambda _s: None)
    assert err.value.code == 2
    assert "scheme is refused" in str(err.value)


def test_main_without_oidc_exits_2(monkeypatch, capsys):
    for key in ("ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"):
        monkeypatch.delenv(key, raising=False)
    assert bpt.main() == 2
    assert "::error::no OIDC request URL" in capsys.readouterr().out

"""Tests for rediacc_ci.ops.new_device_mail_proof against fixtures built from the ET3 snapshot: no network.

Every clause has a control that breaks exactly the thing it reads and expects that clause, and no other, to fail; a proof whose clause cannot fail is caught here before a bench run.
"""

from __future__ import annotations

import http.client
import json
import re
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import login_bench
from rediacc_ci.ops import new_device_mail_proof as ndm
from rediacc_ci.well_known import SITE_ORIGIN

EMAIL = "member@bench.example"
PASSWORD = "member-password-value"  # nosec - fixture
SEED = "JBSWY3DPEHPK3PXP"  # nosec - fixture
SNAPSHOTS = paths.repo_root().joinpath(*ndm.SNAPSHOT_DIR_PARTS)


def _received(suffix: str) -> str:
    """The pinned mail as this run would receive it: the member's address and the run's browser."""
    text = (SNAPSHOTS / (ndm.SNAPSHOT_NAME + suffix)).read_text(encoding="utf-8")
    # The snapshot files open with a subject line that the mail itself does not carry.
    text = re.sub(r"\A(<!-- Subject: .*? -->\n|Subject: .*\n\n)", "", text)
    return text.replace("ada@example.com", EMAIL).replace("Chrome on macOS", ndm.BROWSER)


HTML = _received(".html")
TEXT = _received(".txt")


def row(html: str | None = HTML, text: str = TEXT) -> dict:
    out = {"subject": ndm.expected().subject, "text_body": text}
    if html is not None:
        out["html_body"] = html
    return out


def failed(mail: dict | None) -> dict[str, str]:
    return {c.name: c.why for c in ndm.judge(ndm.expected(), mail, EMAIL) if c.why is not None}


def swap(source: str, old: str, new: str) -> str:
    assert old in source, old
    return source.replace(old, new, 1)


def test_the_snapshot_yields_the_pinned_structure() -> None:
    pinned = ndm.expected()
    assert pinned.subject == "New device login detected on your Rediacc account"
    assert pinned.heading == "New Device Login Detected"
    assert pinned.notice == "A new sign-in to your Rediacc account"
    assert pinned.labels == ("Account", "IP address", "Location", "Browser and device", "Time")
    assert pinned.password_path == "/account/settings/account/security"
    assert [label for label, _ in pinned.footer_links] == ["Manage notifications", "Help"]


def test_every_clause_holds_on_the_pinned_mail() -> None:
    checks = ndm.judge(ndm.expected(), row(), EMAIL)
    assert [c.name for c in checks] == list(ndm.CLAUSES)
    assert failed(row()) == {}


def test_no_mail_fails_every_clause() -> None:
    assert list(failed(None)) == list(ndm.CLAUSES)


@pytest.mark.parametrize(
    ("clause", "old", "new"),
    [
        ("text-heading", "New Device Login Detected\n\n", "Sign-in\n\n"),
        ("text-notice", "A new sign-in to your Rediacc account\n", "A sign-in\n"),
        ("text-table", "Location: Germany\n", ""),
        ("text-table", "Account: " + EMAIL, "Account: other@bench.example"),
        ("text-table", ndm.BROWSER, "Unknown browser"),
        ("text-table", "IP address: 203.0.113.7", "IP address: "),
        ("text-password-link", "/account/settings/account/security", "/account/settings"),
        ("text-password-link", "(https://", "(http://"),
    ],
)
def test_a_text_clause_fails_alone(clause: str, old: str, new: str) -> None:
    assert list(failed(row(text=swap(TEXT, old, new)))) == [clause]


def _notice_block() -> str:
    found = re.search(
        r'<table role="presentation" width="100%"[^\n]*\n  <tr><td[^\n]*\n</table>\n', HTML
    )
    assert found
    return found.group(0)


@pytest.mark.parametrize(
    ("clause", "old", "new"),
    [
        ("html-heading", ">New Device Login Detected</h1>", ">Sign-in</h1>"),
        ("html-notice", ">A new sign-in to your Rediacc account</td>", ">A sign-in</td>"),
        ("html-table", ">Location</td>", ">Place</td>"),
        ("html-table", ">" + EMAIL + "</td>", ">other@bench.example</td>"),
        ("html-table", ">" + ndm.BROWSER + "</td>", ">Unknown browser</td>"),
        ("html-table", ">Germany</td>", "></td>"),
        (
            "html-password-link",
            '/account/settings/account/security" class',
            '/account/settings" class',
        ),
        ("html-footer-links", ">Help</a>", ">Support</a>"),
        ("html-footer-links", "/account/settings/notifications", "/account/settings"),
        (
            "html-footer-links",
            'href="' + SITE_ORIGIN,
            'href="' + SITE_ORIGIN.replace("https:", "http:"),
        ),
    ],
)
def test_an_html_clause_fails_alone(clause: str, old: str, new: str) -> None:
    assert list(failed(row(html=swap(HTML, old, new)))) == [clause]


def test_a_notice_missing_or_below_the_table_fails() -> None:
    block = _notice_block()
    assert list(failed(row(html=swap(HTML, block, "")))) == ["html-notice"]
    moved = swap(swap(HTML, block, ""), '<p class="rd-text"', block + '<p class="rd-text"')
    assert list(failed(row(html=moved))) == ["html-notice"]


def test_the_captured_mail_clause_reads_the_subject() -> None:
    assert list(failed({**row(), "subject": "Another mail"})) == ["captured-mail"]


def test_a_store_without_html_fails_the_html_clauses_only() -> None:
    reds = failed(row(html=None))
    assert list(reds) == [c for c in ndm.CLAUSES if c.startswith("html-")]
    assert set(reds.values()) == {ndm.NO_HTML}
    assert list(failed({**row(), "html_body": None})) == list(reds)


def test_parse_args_takes_a_bench_config_only() -> None:
    assert ndm.parse_args(["--config", "eu-bench"]) == "eu"
    for bad in ([], ["--config"], ["--config", "rediacc"], ["x", "--config", "eu-bench"]):
        with pytest.raises(ndm.ProofError) as raised:
            ndm.parse_args(bad)
        assert raised.value.rc == 2


def test_member_values_need_all_three_and_name_the_missing() -> None:
    env = dict(zip(ndm.MEMBER_NAMES, (EMAIL, PASSWORD, SEED), strict=True))
    assert ndm.member_values(env) == {
        login_bench.EMAIL_ENV: EMAIL,
        login_bench.PW_ENV: PASSWORD,
        login_bench.TOTP_SEED_ENV: SEED,
    }
    env[ndm.MEMBER_NAMES[1]] = login_bench.PLACEHOLDER
    with pytest.raises(ndm.ProofError) as raised:
        ndm.member_values(env)
    assert raised.value.rc == 2
    assert ndm.MEMBER_NAMES[1] in str(raised.value)
    assert EMAIL not in str(raised.value)


def test_the_user_agent_is_new_each_time_and_applies_only_inside(monkeypatch) -> None:
    sent: list[dict] = []

    def fake(*args, **_kwargs):
        sent.append(dict(args[4] or {}))

    monkeypatch.setattr(http.client.HTTPSConnection, "request", fake)
    first, second = ndm.fresh_user_agent(), ndm.fresh_user_agent()
    assert first != second
    conn = http.client.HTTPSConnection("bench.invalid")
    with ndm.user_agent(first):
        conn.request("GET", "/", None, {"Cookie": "a=b"})
    conn.request("GET", "/", None, {})
    assert sent == [{"Cookie": "a=b", "User-Agent": first}, {}]


class FakeAccount:
    def __init__(self) -> None:
        self.posts: list[str] = []

    def post(self, route: str, *_body: dict) -> tuple[int, dict]:
        self.posts.append(route)
        return 200, {}


def run_prove(monkeypatch, capsys, answer: str, rc: int = 0) -> tuple[int, str, FakeAccount]:
    account = FakeAccount()
    monkeypatch.setattr(ndm.bench_store, "sign_in", lambda *_: None)

    def capture(argv, env):
        assert ndm.CAPTURE_MODE in argv
        assert env[login_bench.EMAIL_ENV] == EMAIL
        assert EMAIL not in " ".join(argv)
        return rc, answer

    values = {
        login_bench.EMAIL_ENV: EMAIL,
        login_bench.PW_ENV: PASSWORD,
        login_bench.TOTP_SEED_ENV: SEED,
    }
    code = ndm.prove("eu", values, cast("Any", account), capture)
    out = capsys.readouterr()
    return code, out.out + out.err, account


def test_prove_prints_one_line_per_clause_and_signs_out(monkeypatch, capsys) -> None:
    code, printed, account = run_prove(monkeypatch, capsys, json.dumps(row()))
    assert code == 0
    for clause in ndm.CLAUSES:
        assert len(re.findall(r"PASS %s\b" % clause, printed)) == 1
    assert account.posts == ["logout"]
    for secret in (EMAIL, PASSWORD, SEED, "203.0.113.7", "https://"):
        assert secret not in printed


def test_prove_exits_1_and_still_prints_every_clause(monkeypatch, capsys) -> None:
    code, printed, _ = run_prove(monkeypatch, capsys, json.dumps(row(html=None)))
    assert code == 1
    for clause in ndm.CLAUSES:
        word = "FAIL" if clause.startswith("html-") else "PASS"
        assert re.search(r"%s %s\b" % (word, clause), printed), clause
    code, printed, _ = run_prove(monkeypatch, capsys, "null")
    assert code == 1
    assert all("FAIL %s" % clause in printed for clause in ndm.CLAUSES)


def test_a_failed_capture_read_is_an_error(monkeypatch, capsys) -> None:
    with pytest.raises(ndm.ProofError):
        run_prove(monkeypatch, capsys, "", rc=1)


def test_the_capture_child_prints_the_row(monkeypatch, capsys) -> None:
    queries: list[str] = []

    def rows(sql, _target):
        queries.append(sql)
        return [row()]

    monkeypatch.setattr(login_bench, "_d1_rows", rows)
    monkeypatch.setenv(login_bench.EMAIL_ENV, "o'member@bench.example")
    assert ndm.captured_main("2026-12-22T10:00:00", "eu") == 0
    assert json.loads(capsys.readouterr().out) == row()
    assert "SELECT * FROM captured_emails" in queries[0]
    assert "'o''member@bench.example'" in queries[0]
    monkeypatch.setattr(login_bench, "_d1_rows", lambda *_: [])
    monkeypatch.setattr(ndm.time, "sleep", lambda _s: None)
    assert ndm.captured_main("2026-12-22T10:00:00", "eu") == 0
    assert capsys.readouterr().out.strip() == "null"

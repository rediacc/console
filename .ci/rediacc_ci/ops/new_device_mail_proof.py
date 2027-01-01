"""The live proof of the new-device sign-in alert on a bench (agent/plans/PLAN-email-templates.md, box ET-L1).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.new_device_mail_proof --config eu-bench

WHAT IS PROVED. A bench member (the BENCH_GRANT_MEMBER_* values: not the root user, so the alert goes to a throwaway mailbox) signs in with password and TOTP under a User-Agent this run makes up, which no session of the account can carry, so the account server sends the new-device alert. The bench stores outgoing mail in `captured_emails` instead of sending it; the newest alert for the member since the sign-in is read from D1 and judged clause by clause against the structure the ET3 snapshot pins (private/account/tests/unit/__snapshots__/email/security--NewDeviceLoginEmail.en.*): the subject, then heading, notice line, detail table and password link in the text part and again in the HTML part, then the footer links, which the HTML part alone carries.

The capture store keeps only `text_body` today. A row without `html_body` fails every HTML clause with that sentence, while the text clauses still run.

One line is printed per clause (`PASS <clause>` or `FAIL <clause>: why`), every clause is judged, and no address, password, seed, code or link of the mail is printed. The sign-in's session is signed out before the run ends.

WHERE IT RUNS. The run re-executes under the `bench-login-<region>` profile for the member's values, and reads the mail through a child under `deploy-bench-<region>`, which holds the Cloudflare token for that bench's D1.

Exit 0: every clause held. 1: a clause failed, or the sign-in or the mail read was refused. 2: a refusal before anything ran (usage, a missing value).
"""

from __future__ import annotations

import contextlib
import dataclasses
import functools
import http.client
import json
import os
import re
import secrets
import subprocess
import sys
import time
import typing
from datetime import UTC, datetime
from html.parser import HTMLParser
from unittest import mock
from urllib.parse import urlsplit

from rediacc_ci import log, paths
from rediacc_ci.ops import bench_preflight, bench_store, login_bench
from rediacc_ci.ops.login_bench import LoginError

if typing.TYPE_CHECKING:
    from collections.abc import Iterator, Mapping, Sequence

SELF = "rediacc_ci.ops.new_device_mail_proof"
CAPTURE_MODE = "--captured-mail"
MEMBER_NAMES = (
    "BENCH_GRANT_MEMBER_EMAIL",
    "BENCH_GRANT_MEMBER_PASSWORD",
    "BENCH_GRANT_MEMBER_TOTP_SEED",
)
SNAPSHOT_DIR_PARTS = ("private", "account", "tests", "unit", "__snapshots__", "email")
SNAPSHOT_NAME = "security--NewDeviceLoginEmail.en"
# A real Safari User-Agent with a per-run tail: new to the account every run, and still summarized as BROWSER (private/account/src/utils/magic-link-binding.ts summarizeUserAgent).
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15 RediaccMailProof/%s"
BROWSER = "Safari on macOS"
MAIL_QUERY = (
    "SELECT * FROM captured_emails WHERE recipient = %s AND subject = %s "
    "AND created_at >= %s ORDER BY created_at DESC LIMIT 1"
)
NO_HTML = "the capture store keeps no HTML yet"
NO_MAIL = "no new-device alert reached captured_emails for this sign-in"
CLAUSES = (
    "captured-mail",
    "text-heading",
    "text-notice",
    "text-table",
    "text-password-link",
    "html-heading",
    "html-notice",
    "html-table",
    "html-password-link",
    "html-footer-links",
)
ARGC_PROOF = 2
ARGC_CAPTURE = 3
VOID_TAGS = frozenset(("area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta"))


class ProofError(RuntimeError):
    """A refused step; `rc` is the exit status. The message never carries a secret."""

    def __init__(self, message: str, rc: int = 1) -> None:
        super().__init__(message)
        self.rc = rc


# ── the HTML structure ───────────────────────────────────────────────────


class Outline(HTMLParser):
    """The parts of the alert: the card's h1, its notice banner, its detail rows and links, and the links below the card."""

    def __init__(self, source: str) -> None:
        super().__init__(convert_charrefs=True)
        self.heading = ""
        self.notice = ""
        self.rows: list[list[str]] = []
        self.order: list[str] = []
        self.card_links: list[list[str]] = []
        self.footer_links: list[list[str]] = []
        self._stack: list[tuple[str, str]] = []
        self._link: list[str] | None = None
        self.feed(source)
        self.close()

    def _inside(self, tag: str, css: str | None = None) -> bool:
        return any(t == tag and (css is None or css in c.split()) for t, c in self._stack)

    def _table(self) -> list[str] | None:
        """The classes of the innermost open table, None outside any."""
        return next((c.split() for t, c in reversed(self._stack) if t == "table"), None)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in VOID_TAGS:
            return
        values = {name: value or "" for name, value in attrs}
        self._stack.append((tag, values.get("class", "")))
        if tag == "a":
            self._link = ["", values.get("href", "")]
            links = self.card_links if self._inside("td", "rd-card") else self.footer_links
            links.append(self._link)
        if not self._inside("td", "rd-card"):
            return
        table = self._table()
        detail = table is not None and "rd-kv" in table
        if tag == "h1":
            self.order.append("heading")
        elif tag == "table" and detail:
            self.order.append("table")
        elif tag == "table" and not table and "notice" not in self.order:
            self.order.append("notice")
        elif tag == "tr" and detail:
            self.rows.append([])
        elif tag == "td" and detail and self.rows:
            self.rows[-1].append("")

    def handle_endtag(self, tag: str) -> None:
        if tag == "a":
            self._link = None
        for index in range(len(self._stack) - 1, -1, -1):
            if self._stack[index][0] == tag:
                del self._stack[index:]
                return

    def handle_data(self, data: str) -> None:
        if self._link is not None:
            self._link[0] += data
        if not self._inside("td", "rd-card") or not data.strip():
            return
        table = self._table()
        if self._inside("h1"):
            self.heading += data
        elif table is not None and "rd-kv" in table:
            if self.rows and self.rows[-1]:
                self.rows[-1][-1] += data
        elif table == []:
            self.notice += data


@dataclasses.dataclass(frozen=True)
class Expected:
    """What the ET3 snapshot pins, apart from the values of one sign-in."""

    subject: str
    heading: str
    notice: str
    labels: tuple[str, ...]
    password_path: str
    footer_links: tuple[tuple[str, str], ...]


def _links(found: Sequence[Sequence[str]]) -> tuple[tuple[str, str], ...]:
    return tuple((label.strip(), urlsplit(href).path) for label, href in found)


@functools.cache
def expected() -> Expected:
    path = paths.repo_root().joinpath(*SNAPSHOT_DIR_PARTS, SNAPSHOT_NAME + ".html")
    try:
        source = path.read_text(encoding="utf-8")
    except OSError:
        raise ProofError("the ET3 snapshot %s is not readable" % path, rc=2) from None
    subject = re.match(r"<!-- Subject: (.*?) -->", source)
    pinned = Outline(source)
    labels = tuple(row[0].strip() for row in pinned.rows if row)
    if not (subject and pinned.heading and pinned.notice and labels and pinned.card_links):
        raise ProofError(
            "the ET3 snapshot %s no longer has the shape this proof reads" % path, rc=2
        )
    return Expected(
        subject.group(1),
        pinned.heading.strip(),
        pinned.notice.strip(),
        labels,
        _links(pinned.card_links)[0][1],
        _links(pinned.footer_links),
    )


# ── the clauses ──────────────────────────────────────────────────────────


@dataclasses.dataclass(frozen=True)
class Check:
    name: str
    why: str | None


def _table_fault(pinned: Expected, rows: Sequence[tuple[str, str]], email: str) -> str | None:
    """Why the (label, value) rows break the detail table, naming labels and never a value."""
    labels = tuple(label for label, _ in rows)
    if labels != pinned.labels:
        return "the rows are %s, expected %s" % (list(labels), list(pinned.labels))
    empty = [label for label, value in rows if not value]
    if empty:
        return "no value in %s" % ", ".join(empty)
    # The first pinned row is the account, the fourth the browser (renderNewDeviceLoginEmail's order).
    if rows[0][1].lower() != email.lower():
        return "%s is not the signed-in address" % pinned.labels[0]
    if rows[3][1] != BROWSER:
        return "%s is not %s" % (pinned.labels[3], BROWSER)
    return None


def _is_password_link(pinned: Expected, href: str) -> bool:
    parts = urlsplit(href)
    return parts.scheme == "https" and parts.path == pinned.password_path


def _text_faults(pinned: Expected, text: str, email: str) -> dict[str, str | None]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    rows = []
    for line in lines:
        label, colon, value = line.partition(":")
        if colon and label in pinned.labels:
            rows.append((label, value.strip()))
    linked = any(
        _is_password_link(pinned, href) for line in lines for href in re.findall(r"\((\S+)\)", line)
    )
    return {
        "text-heading": None
        if lines[:1] == [pinned.heading]
        else "the first line is not the heading",
        "text-notice": None
        if lines[1:2] == [pinned.notice]
        else "the notice line does not follow the heading",
        "text-table": _table_fault(pinned, rows, email),
        "text-password-link": None if linked else "no https link to %s" % pinned.password_path,
    }


def _html_faults(pinned: Expected, source: str, email: str) -> dict[str, str | None]:
    got = Outline(source)
    rows = [(row[0].strip(), "".join(row[1:]).strip()) for row in got.rows if row]
    notice_ok = got.notice.strip() == pinned.notice and got.order[:3] == [
        "heading",
        "notice",
        "table",
    ]
    https = all(urlsplit(href).scheme == "https" for _, href in got.footer_links)
    footer_ok = https and _links(got.footer_links) == pinned.footer_links
    return {
        "html-heading": None
        if got.heading.strip() == pinned.heading
        else "the card's h1 is not the heading",
        "html-notice": None
        if notice_ok
        else "no notice banner with the pinned line between the heading and the table",
        "html-table": _table_fault(pinned, rows, email),
        "html-password-link": None
        if any(_is_password_link(pinned, href) for _, href in got.card_links)
        else "no https link to %s in the card" % pinned.password_path,
        "html-footer-links": None
        if footer_ok
        else "the footer does not carry the https links %s"
        % ", ".join("%s (%s)" % link for link in pinned.footer_links),
    }


def judge(pinned: Expected, mail: Mapping[str, object] | None, email: str) -> list[Check]:
    """One Check per clause of CLAUSES, in that order; `mail` is the captured row, None when there is none."""
    if mail is None:
        return [Check(name, NO_MAIL) for name in CLAUSES]
    faults: dict[str, str | None] = {
        "captured-mail": None
        if mail.get("subject") == pinned.subject
        else "the subject is not the alert's"
    }
    faults.update(_text_faults(pinned, str(mail.get("text_body") or ""), email))
    html = mail.get("html_body")
    if isinstance(html, str) and html:
        faults.update(_html_faults(pinned, html, email))
    else:
        faults.update({name: NO_HTML for name in CLAUSES if name.startswith("html-")})
    return [Check(name, faults[name]) for name in CLAUSES]


# ── the sign-in and the mail read ────────────────────────────────────────


def fresh_user_agent() -> str:
    return USER_AGENT % secrets.token_hex(8)


@contextlib.contextmanager
def user_agent(value: str) -> Iterator[None]:
    """Every HTTPS request inside carries `value` as its User-Agent: the account client (login_bench.AccountApi) takes no header of its own."""
    original = http.client.HTTPSConnection.request

    def request(self, method, url, body=None, headers=None, **kwargs):
        original(self, method, url, body, {**(headers or {}), "User-Agent": value}, **kwargs)

    with mock.patch.object(http.client.HTTPSConnection, "request", request):
        yield


def captured_main(since: str, region: str) -> int:
    """`--captured-mail`, run under the bench's deploy profile: print the newest alert row for the recipient since `since` as JSON, or `null`. The parent process alone reads stdout, which holds live links."""
    email = os.environ.get(login_bench.EMAIL_ENV) or ""
    literal = login_bench._sql_literal
    sql = MAIL_QUERY % (literal(email), literal(expected().subject), literal(since))
    rows: list[dict] = []
    for attempt in range(login_bench.MAIL_ATTEMPTS):
        if attempt:
            time.sleep(login_bench.MAIL_WAIT_S)
        rows = login_bench._d1_rows(sql, login_bench.target_for(region))
        if rows:
            break
    print(json.dumps(rows[0] if rows else None))
    return 0


def read_captured(
    email: str, since: str, region: str, capture: login_bench.Capture
) -> Mapping[str, object] | None:
    child = login_bench._with_ci_path(login_bench.base_env(os.environ))
    child[login_bench.EMAIL_ENV] = email
    rc, out = capture(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            bench_preflight.profile_for(login_bench.D1_PROFILE_ROLE, region),
            "--",
            sys.executable,
            "-m",
            SELF,
            CAPTURE_MODE,
            since,
            region,
        ],
        child,
    )
    lines = out.strip().splitlines()
    try:
        if rc != 0 or not lines:
            raise ValueError
        row = json.loads(lines[-1])
    except ValueError:
        raise ProofError("the captured mail could not be read (exit %d)" % rc) from None
    return row if isinstance(row, dict) else None


def prove(
    region: str,
    values: Mapping[str, str],
    account: login_bench.AccountApi,
    capture: login_bench.Capture,
) -> int:
    """Sign in under a new User-Agent, read the alert, print one line per clause; 0 when all hold."""
    pinned = expected()
    email = values[login_bench.EMAIL_ENV]
    since = (datetime.now(UTC) - login_bench.CLOCK_SKEW).strftime("%Y-%m-%dT%H:%M:%S")
    with user_agent(fresh_user_agent()):
        bench_store.sign_in(account, values)
        log.step("the bench member signed in under a new User-Agent")
        try:
            mail = read_captured(email, since, region, capture)
        finally:
            status, _ = account.post("logout")
            if status != 200:
                log.warn("POST /auth/logout answered HTTP %d" % status)
    checks = judge(pinned, mail, email)
    for check in checks:
        if check.why is None:
            log.success("PASS %s" % check.name)
        else:
            log.error("FAIL %s: %s" % (check.name, check.why))
    return 1 if any(check.why is not None for check in checks) else 0


# ── entry ────────────────────────────────────────────────────────────────


def parse_args(argv: Sequence[str]) -> str:
    """The region of `--config <name>`; a ProofError (rc 2) for anything else."""
    by_config = {config: region for region, config in login_bench.REGION_CONFIGS.items()}
    if len(argv) != ARGC_PROOF or argv[0] != "--config" or argv[1] not in by_config:
        raise ProofError(
            "usage: new_device_mail_proof --config %s" % "|".join(sorted(by_config)), rc=2
        )
    return by_config[argv[1]]


def member_values(env: Mapping[str, str]) -> dict[str, str]:
    """The bench member's sign-in values under login_bench's names; a ProofError (rc 2) naming the missing ones."""
    missing = [n for n in MEMBER_NAMES if env.get(n) in (None, "", login_bench.PLACEHOLDER)]
    if missing:
        raise ProofError("the bench member values are not set: %s" % ", ".join(missing), rc=2)
    email, password, seed = (env[n] for n in MEMBER_NAMES)
    return {
        login_bench.EMAIL_ENV: email,
        login_bench.PW_ENV: password,
        login_bench.TOTP_SEED_ENV: seed,
    }


def _reexec(argv: Sequence[str], region: str) -> int | None:
    """This entry point under REGION's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    role = bench_store.PROFILE_ROLE
    foreign = bench_preflight.foreign_profiles(role, region, bound)
    if foreign:
        raise ProofError(
            "new_device_mail_proof for %s refuses to run under %s: that profile binds another "
            "bench's credentials" % (region, ", ".join(foreign)),
            rc=2,
        )
    profile = bench_preflight.profile_for(role, region)
    if profile in bound:
        return None
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile,
            "--",
            sys.executable,
            "-m",
            SELF,
            *argv,
        ],
        env=login_bench._with_ci_path(os.environ),
        check=False,
    ).returncode


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    try:
        if len(args) == ARGC_CAPTURE and args[0] == CAPTURE_MODE:
            return captured_main(args[1], args[2])
        region = parse_args(args)
        rebound = _reexec(args, region)
        if rebound is not None:
            return rebound
        values = member_values(os.environ)
        subprocess.run(
            [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
            env=login_bench._with_ci_path(login_bench.base_env(os.environ)),
            check=False,
        )
        account = login_bench.AccountApi(login_bench.target_for(region).server)
        rc = prove(region, values, account, login_bench._subprocess_capture)
    except (ProofError, LoginError) as exc:
        log.error(str(exc))
        return exc.rc
    if rc == 0:
        log.success("the new-device alert held on the %s bench" % region)
    return rc


if __name__ == "__main__":
    sys.exit(main())

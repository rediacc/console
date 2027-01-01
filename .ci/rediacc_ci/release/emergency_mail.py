"""The emergency mail of a red release smoke (PLAN-account-api-health D-mail, box R1).

A red real-edge smoke is already confirmed by the smoke's own retries, and the operator must read it before choosing a rollback, so the mail goes DIRECTLY through SES v2 (SigV4) from the emergency sender to OPS_ALERT_EMAILS instead of waiting for the ops-health cron and its transition rule. The same red is also posted to the ops-health ingest (source `release-smoke`), which owns the recovery mail.

`send(region, route, status, excerpt, rollback)` returns the SES MessageId for the release record. No recipient address reaches stdout, stderr, an exception text or the returned record: SES error bodies are scrubbed of every recipient before they are kept.

Environment: OPS_ALERT_EMAILS (comma-separated), AWS_SES_ACCESS_KEY_ID_EU, AWS_SES_SECRET_ACCESS_KEY_EU, AWS_SES_REGION_EU, optional OPS_MAIL_FROM_EMERGENCY (default emergency@notify.rediacc.cloud), and OPS_HEALTH_INGEST_TOKEN for the ingest post.

Exit codes of the CLI: 0 sent and the ingest took the red, 1 the send failed or the ingest post failed (both recorded in the printed JSON record), 2 a bad argument or missing setting.

    PYTHONPATH=.ci python3 -m rediacc_ci.release.emergency_mail --region eu --route portal-me --status 500 --excerpt TEXT --rollback-file FILE
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import http.client
import json
import os
import pathlib
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from rediacc_ci.release import ops_health_post

DEFAULT_FROM = "emergency@notify.rediacc.cloud"
SUBJECT_PREFIX = "[EMERGENCY]"
INGEST_SOURCE = "release-smoke"
EXCERPT_CHARS = 2048
ERROR_CHARS = 300
SEND_TIMEOUT_S = 20
REQUIRED = (
    "OPS_ALERT_EMAILS",
    "AWS_SES_ACCESS_KEY_ID_EU",
    "AWS_SES_SECRET_ACCESS_KEY_EU",
    "AWS_SES_REGION_EU",
)

Connector = Callable[..., Any]


class MailError(Exception):
    """A send that did not produce a MessageId; the text never carries a recipient."""


class MailSetupError(MailError):
    """A missing setting, named but never valued."""


def recipients(env: Mapping[str, str]) -> list[str]:
    return [item.strip() for item in env.get("OPS_ALERT_EMAILS", "").split(",") if item.strip()]


def _scrub(text: str, env: Mapping[str, str]) -> str:
    for address in recipients(env):
        text = text.replace(address, "<recipient>")
    return text[:ERROR_CHARS]


def _hmac(key: bytes, message: str) -> bytes:
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


def sign(
    *,
    host: str,
    path: str,
    body: bytes,
    region: str,
    access_key: str,
    secret_key: str,
    now: datetime,
) -> dict[str, str]:
    """SigV4 headers for a JSON POST to SES v2: host, content-type, x-amz-content-sha256 and x-amz-date are signed."""
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    day = stamp[:8]
    payload_hash = hashlib.sha256(body).hexdigest()
    signed = "content-type;host;x-amz-content-sha256;x-amz-date"
    canonical = "\n".join(
        [
            "POST",
            path,
            "",
            f"content-type:application/json\nhost:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{stamp}\n",
            signed,
            payload_hash,
        ]
    )
    scope = f"{day}/{region}/ses/aws4_request"
    to_sign = "\n".join(
        ["AWS4-HMAC-SHA256", stamp, scope, hashlib.sha256(canonical.encode()).hexdigest()]
    )
    key = _hmac(
        _hmac(_hmac(_hmac(("AWS4" + secret_key).encode(), day), region), "ses"), "aws4_request"
    )
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return {
        "Content-Type": "application/json",
        "X-Amz-Date": stamp,
        "X-Amz-Content-Sha256": payload_hash,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, "
            f"SignedHeaders={signed}, Signature={signature}"
        ),
    }


def compose(
    region: str, route: str, status: int, excerpt: str, rollback: Mapping[str, str] | str
) -> tuple[str, str]:
    """The subject and the plain-text body."""
    subject = f"{SUBJECT_PREFIX} release smoke red: {region} {route} answered {status}"
    if isinstance(rollback, str):
        commands = rollback
    else:
        commands = "\n".join(f"{name}: {command}" for name, command in rollback.items())
    text = "\n".join(
        [
            f"Region: {region}",
            f"Failing route: {route}",
            f"Status: {status}",
            "",
            "Body excerpt:",
            excerpt[:EXCERPT_CHARS],
            "",
            "No rollback was run. A Worker rollback can break on rows the new code wrote and a D1 restore erases customer writes, so the choice is the operator's. The commands, in order:",
            commands,
            "",
        ]
    )
    return subject, text


def send(
    region: str,
    route: str,
    status: int,
    excerpt: str,
    rollback: Mapping[str, str] | str,
    *,
    env: Mapping[str, str] | None = None,
    connect: Connector | None = None,
    now: datetime | None = None,
) -> str:
    """One SES send of the emergency mail; returns the MessageId. Raises MailError, with no recipient in its text, on any failure."""
    environment = os.environ if env is None else env
    missing = [name for name in REQUIRED if not environment.get(name)]
    if missing:
        raise MailSetupError("emergency mail is not set up, missing " + ", ".join(missing))
    to = recipients(environment)
    ses_region = environment["AWS_SES_REGION_EU"]
    host = f"email.{ses_region}.amazonaws.com"
    path = "/v2/email/outbound-emails"
    subject, text = compose(region, route, status, excerpt, rollback)
    body = json.dumps(
        {
            "FromEmailAddress": environment.get("OPS_MAIL_FROM_EMERGENCY") or DEFAULT_FROM,
            "Destination": {"ToAddresses": to},
            "Content": {
                "Simple": {
                    "Subject": {"Data": subject, "Charset": "UTF-8"},
                    "Body": {"Text": {"Data": text, "Charset": "UTF-8"}},
                }
            },
        }
    ).encode()
    headers = sign(
        host=host,
        path=path,
        body=body,
        region=ses_region,
        access_key=environment["AWS_SES_ACCESS_KEY_ID_EU"],
        secret_key=environment["AWS_SES_SECRET_ACCESS_KEY_EU"],
        now=now or datetime.now(UTC),
    )
    conn = (connect or http.client.HTTPSConnection)(host, 443, timeout=SEND_TIMEOUT_S)
    try:
        conn.request("POST", path, body=body, headers=headers)
        response = conn.getresponse()
        answer = response.read().decode("utf-8", "replace")
        code = int(response.status)
    except (OSError, http.client.HTTPException) as exc:
        raise MailError(f"SES request failed: {_scrub(str(exc), environment)}") from None
    finally:
        conn.close()
    if not 200 <= code < 300:
        raise MailError(f"SES answered {code}: {_scrub(answer, environment)}")
    try:
        message_id = str(json.loads(answer).get("MessageId", ""))
    except (ValueError, AttributeError):
        message_id = ""
    if not message_id:
        raise MailError(f"SES answered {code} without a MessageId")
    return message_id


def notify(
    region: str,
    route: str,
    status: int,
    excerpt: str,
    rollback: Mapping[str, str] | str,
    *,
    env: Mapping[str, str] | None = None,
    connect: Connector | None = None,
    ingest_connect: Connector | None = None,
    sleep: Callable[[float], None] = time.sleep,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Send the mail and post `red` to the ingest; the record for the release, never an address. A failed send is recorded with its error and the ingest post is still made."""
    environment = os.environ if env is None else env
    record: dict[str, Any] = {
        "region": region,
        "route": route,
        "status": status,
        "sent": False,
        "message_id": "",
        "error": "",
        "ingest_rc": None,
    }
    try:
        record["message_id"] = send(
            region, route, status, excerpt, rollback, env=environment, connect=connect, now=now
        )
        record["sent"] = True
    except MailError as exc:
        record["error"] = str(exc)
    detail = f"{region} {route} answered {status}: {excerpt}"
    for address in recipients(environment):
        detail = detail.replace(address, "<recipient>")
    record["ingest_rc"] = ops_health_post.post(
        source=INGEST_SOURCE,
        state="red",
        detail=detail,
        env=environment,
        connect=ingest_connect,
        sleep=sleep,
    )
    return record


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="emergency_mail", description="Mail the operator a red release smoke."
    )
    parser.add_argument("--region", required=True)
    parser.add_argument("--route", required=True)
    parser.add_argument("--status", required=True, type=int)
    parser.add_argument("--excerpt", default="")
    parser.add_argument(
        "--rollback-file", type=pathlib.Path, help="the rollback commands, one per line"
    )
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    env: Mapping[str, str] | None = None,
    connect: Connector | None = None,
    ingest_connect: Connector | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    try:
        args = _parser().parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code else 0
    rollback = ""
    if args.rollback_file:
        try:
            rollback = args.rollback_file.read_text(encoding="utf-8")
        except OSError as exc:
            print(f"emergency_mail: cannot read the rollback file: {exc.strerror}", file=sys.stderr)
            return 2
    record = notify(
        args.region,
        args.route,
        args.status,
        args.excerpt,
        rollback,
        env=env,
        connect=connect,
        ingest_connect=ingest_connect,
        sleep=sleep,
    )
    print(json.dumps(record))
    if record["sent"]:
        if record["ingest_rc"] != 0:
            print(
                "emergency_mail: the mail was sent but the ingest post failed (rc %s): the "
                "release-smoke red is not recorded, so no recovery mail follows"
                % record["ingest_rc"],
                file=sys.stderr,
            )
            return 1
        return 0
    return 2 if record["error"].startswith("emergency mail is not set up") else 1


if __name__ == "__main__":
    raise SystemExit(main())

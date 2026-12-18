"""The emergency mail (PLAN-account-api-health R1): a fake SES transport, never a real send."""

from __future__ import annotations

import hashlib
import hmac
import json
from datetime import UTC, datetime
from typing import Any

import pytest

from rediacc_ci.release import emergency_mail

ADDRESS = "ops-person@example.test"
ADDRESS_2 = "second@example.test"
ENV = {
    "OPS_ALERT_EMAILS": f"{ADDRESS}, {ADDRESS_2}",
    "AWS_SES_ACCESS_KEY_ID_EU": "AKIATESTKEY",
    "AWS_SES_SECRET_ACCESS_KEY_EU": "secret-for-test",
    "AWS_SES_REGION_EU": "eu-west-1",
    "OPS_HEALTH_INGEST_TOKEN": "ingest-token",
}
ROLLBACK = {"1_console_executor": "rdc off", "3_account": "wrangler rollback abc"}
NOW = datetime(2026, 11, 28, 7, 40, 14, tzinfo=UTC)


class Transport:
    """A connector stand-in recording each request; answers from a script of (status, body) or exceptions."""

    def __init__(self, *script: Any) -> None:
        self.script = list(script)
        self.requests: list[dict[str, Any]] = []
        self.hosts: list[str] = []

    def __call__(self, host: str, _port: int, *, timeout: float) -> Any:
        assert timeout > 0
        self.hosts.append(host)
        return Conn(self)


class Conn:
    def __init__(self, transport: Transport) -> None:
        self.transport = transport
        self.status = 200
        self.text = b""

    def request(self, method: str, path: str, body: bytes, headers: dict[str, str]) -> None:
        self.transport.requests.append(
            {"method": method, "path": path, "body": body, "headers": headers}
        )
        step = self.transport.script[
            min(len(self.transport.requests), len(self.transport.script)) - 1
        ]
        if isinstance(step, Exception):
            raise step
        self.status, text = step
        self.text = text.encode()

    def getresponse(self) -> Conn:
        return self

    def read(self) -> bytes:
        return self.text

    def close(self) -> None:
        return None


def ok_ses() -> Transport:
    return Transport((200, json.dumps({"MessageId": "0000-test-message-id"})))


def no_sleep(_s: float) -> None:
    return None


def ingest_ok() -> Transport:
    return Transport((200, "{}"))


def test_send_signs_a_v2_post_and_returns_the_message_id() -> None:
    ses = ok_ses()
    message_id = emergency_mail.send(
        "eu", "portal-me", 500, "boom", ROLLBACK, env=ENV, connect=ses, now=NOW
    )
    assert message_id == "0000-test-message-id"
    (request,) = ses.requests
    assert ses.hosts == ["email.eu-west-1.amazonaws.com"]
    assert request["method"] == "POST"
    assert request["path"] == "/v2/email/outbound-emails"
    auth = request["headers"]["Authorization"]
    assert auth.startswith(
        "AWS4-HMAC-SHA256 Credential=AKIATESTKEY/20261128/eu-west-1/ses/aws4_request"
    )
    assert "SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date" in auth
    payload = json.loads(request["body"])
    assert payload["FromEmailAddress"] == "emergency@notify.rediacc.cloud"
    assert payload["Destination"]["ToAddresses"] == [ADDRESS, ADDRESS_2]
    subject = payload["Content"]["Simple"]["Subject"]["Data"]
    assert subject.startswith("[EMERGENCY]")
    text = payload["Content"]["Simple"]["Body"]["Text"]["Data"]
    for needle in ("eu", "portal-me", "500", "boom", "rdc off", "wrangler rollback abc"):
        assert needle in text


def test_the_signature_value_matches_an_independent_sigv4_derivation() -> None:
    """The Signature is checked, not only the Credential prefix: the literal was derived once, by hand from the SigV4 spec's steps (canonical request, string to sign, the date/region/service/terminator key chain), and the test derives it again beside `sign`, so a wrong canonical request or key chain fails here before a real send."""
    body = b'{"a": 1}'
    host, path = "email.eu-west-1.amazonaws.com", "/v2/email/outbound-emails"
    headers = emergency_mail.sign(
        host=host,
        path=path,
        body=body,
        region="eu-west-1",
        access_key="AKIATESTKEY",
        secret_key="secret-for-test",
        now=NOW,
    )
    pinned = "bd882904484fa22ede75d274e4489afdc8204a58566885ab5d28e5874d0f0d6f"
    assert headers["Authorization"].endswith("Signature=" + pinned)
    payload_hash = hashlib.sha256(body).hexdigest()
    canonical = (
        f"POST\n{path}\n\ncontent-type:application/json\nhost:{host}\n"
        f"x-amz-content-sha256:{payload_hash}\nx-amz-date:20261128T074014Z\n\n"
        f"content-type;host;x-amz-content-sha256;x-amz-date\n{payload_hash}"
    )
    string_to_sign = (
        "AWS4-HMAC-SHA256\n20261128T074014Z\n20261128/eu-west-1/ses/aws4_request\n"
        + hashlib.sha256(canonical.encode()).hexdigest()
    )
    key = b"AWS4secret-for-test"
    for part in ("20261128", "eu-west-1", "ses", "aws4_request"):
        key = hmac.new(key, part.encode(), hashlib.sha256).digest()
    expected = hmac.new(key, string_to_sign.encode(), hashlib.sha256).hexdigest()
    assert expected == pinned
    # control: another secret signs differently
    other = emergency_mail.sign(
        host=host,
        path=path,
        body=body,
        region="eu-west-1",
        access_key="AKIATESTKEY",
        secret_key="another-secret",
        now=NOW,
    )
    assert other["Authorization"] != headers["Authorization"]


def test_the_emergency_sender_var_overrides_the_default() -> None:
    ses = ok_ses()
    env = {**ENV, "OPS_MAIL_FROM_EMERGENCY": "page@rediacc.test"}
    emergency_mail.send("eu", "r", 500, "", "cmd", env=env, connect=ses, now=NOW)
    assert json.loads(ses.requests[0]["body"])["FromEmailAddress"] == "page@rediacc.test"


def test_one_send_per_red_and_the_ingest_gets_a_red_post(
    capsys: pytest.CaptureFixture[str],
) -> None:
    ses, ingest = ok_ses(), ingest_ok()
    record = emergency_mail.notify(
        "eu",
        "portal-me",
        500,
        "boom",
        ROLLBACK,
        env=ENV,
        connect=ses,
        ingest_connect=ingest,
        now=NOW,
    )
    assert len(ses.requests) == 1
    assert record["sent"] is True
    assert record["message_id"] == "0000-test-message-id"
    assert record["ingest_rc"] == 0
    (post,) = ingest.requests
    assert post["path"] == "/v1/ingest"
    posted = json.loads(post["body"])
    assert (posted["source"], posted["state"]) == ("release-smoke", "red")
    out = capsys.readouterr()
    assert ADDRESS not in out.out + out.err + json.dumps(record)


def test_a_failed_send_is_recorded_exits_nonzero_and_hides_the_address(
    capsys: pytest.CaptureFixture[str],
) -> None:
    ses = Transport((400, f"MessageRejected: address {ADDRESS} is not verified"))
    rc = emergency_mail.main(
        [
            "--region",
            "eu",
            "--route",
            "portal-me",
            "--status",
            "500",
            "--excerpt",
            f"x {ADDRESS_2}",
        ],
        env=ENV,
        connect=ses,
        ingest_connect=ingest_ok(),
        sleep=no_sleep,
    )
    assert rc == 1
    out = capsys.readouterr()
    record = json.loads(out.out.splitlines()[-1])
    assert record["sent"] is False
    assert "SES answered 400" in record["error"]
    assert ADDRESS not in out.out + out.err
    assert ADDRESS_2 not in out.out + out.err
    assert record["ingest_rc"] == 0


def test_a_transport_error_is_a_recorded_failure_without_the_address() -> None:
    ses = Transport(OSError(f"connection reset talking about {ADDRESS}"))
    record = emergency_mail.notify(
        "eu", "r", 500, "", "cmd", env=ENV, connect=ses, ingest_connect=ingest_ok(), now=NOW
    )
    assert record["sent"] is False
    assert ADDRESS not in json.dumps(record)


def test_an_answer_without_a_message_id_is_a_failure() -> None:
    with pytest.raises(emergency_mail.MailError, match="without a MessageId"):
        emergency_mail.send(
            "eu", "r", 500, "", "cmd", env=ENV, connect=Transport((200, "{}")), now=NOW
        )


def test_a_missing_setting_is_named_and_exits_2(capsys: pytest.CaptureFixture[str]) -> None:
    env = {k: v for k, v in ENV.items() if k != "AWS_SES_REGION_EU"}
    ses = ok_ses()
    rc = emergency_mail.main(
        ["--region", "eu", "--route", "r", "--status", "500"],
        env=env,
        connect=ses,
        ingest_connect=ingest_ok(),
        sleep=no_sleep,
    )
    assert rc == 2
    assert ses.requests == []
    assert "AWS_SES_REGION_EU" in capsys.readouterr().out


def test_a_sent_mail_with_a_failed_ingest_post_exits_1_and_says_so(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The ingest owns the recovery mail, so a red it never received is a failure of the step even though the mail went out."""
    argv = ["--region", "eu", "--route", "portal-me", "--status", "500"]
    rc = emergency_mail.main(
        argv,
        env=ENV,
        connect=ok_ses(),
        ingest_connect=Transport((500, "down")),
        sleep=no_sleep,
    )
    out = capsys.readouterr()
    record = json.loads(out.out.splitlines()[-1])
    assert record["sent"] is True
    assert record["ingest_rc"] != 0
    assert rc == 1
    assert "ingest post failed" in out.err
    # control: both succeeded, exit 0, nothing on stderr
    rc = emergency_mail.main(
        argv, env=ENV, connect=ok_ses(), ingest_connect=ingest_ok(), sleep=no_sleep
    )
    assert rc == 0
    assert capsys.readouterr().err == ""

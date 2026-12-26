"""A reset_bench wipe that stops part way leaves a record and a refusal (PR-TASK a43284ad, F2).

On 2026-11-27 `timeout 100 python3 -m rediacc_ci.ops.reset_bench --yes 2>&1 | tail -4` wiped the bench D1, began deleting configs-bench one key at a time, and was killed by SIGTERM mid-loop: no count printed, nothing recorded, and a D1 restore an hour later re-attached rows to deleted objects. These tests send the signal after k deletes and require the `PARTIAL <n> of <m> deleted` line, the `bench-<region>-partial-wipe.json` marker, written before the D1 is touched, and deploy_bench's refusal while it exists. Every Cloudflare seam is a fake; nothing reaches a real bench.
"""

from __future__ import annotations

import base64
import hashlib
import html
import os
import re
import signal

import pytest

from rediacc_ci.ops import config_blob_audit, deploy_bench, reset_bench
from rediacc_ci.tests.test_ops_reset_bench_region import ARMED, _world

REAL_WIPE_R2 = reset_bench._wipe_r2
BUCKET = "configs-bench-us"
AUDIT_BUCKET = "audit-bench-us"


class KilledError(Exception):
    """Raised by the test's own SIGTERM/SIGINT handler: the signal reached code that installed none."""


@pytest.fixture
def marker_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(config_blob_audit, "marker_root", lambda: tmp_path)
    return tmp_path


@pytest.fixture
def fallback_handler():
    """A handler that raises instead of killing pytest, so code with no handler of its own fails the test rather than the run."""

    def raise_killed(signum, _frame):
        raise KilledError(signum)

    saved = {s: signal.signal(s, raise_killed) for s in (signal.SIGTERM, signal.SIGINT)}
    yield raise_killed
    for sig, old in saved.items():
        signal.signal(sig, old)


class FakeR2:
    """The S3 endpoint of two buckets: a listing, per-key DELETE (today's loop) and the DeleteObjects POST, sending SIG after `kill_after` keys are deleted."""

    def __init__(self, keys, kill_after=None, sig=signal.SIGTERM, errors=()):
        self.objects = {BUCKET: list(keys), AUDIT_BUCKET: ["a/1", "a/2"]}
        self.kill_after = kill_after
        self.sig = sig
        self.errors = set(errors)
        self.deleted = 0
        self.posts: list[tuple[str, str, tuple]] = []
        self.sent = False

    def _deleted(self, n):
        self.deleted += n
        if self.kill_after is not None and self.deleted >= self.kill_after and not self.sent:
            self.sent = True
            os.kill(os.getpid(), self.sig)

    def __call__(self, creds, method, path, body=None, headers=()):
        bucket, _, rest = path.partition("?") if method != "DELETE" else path.partition("/")
        if method == "GET":
            listed = "".join(
                "<Contents><Key>%s</Key></Contents>" % html.escape(k) for k in self.objects[bucket]
            )
            return 200, (
                "<ListBucketResult><IsTruncated>false</IsTruncated>%s</ListBucketResult>" % listed
            )
        if method == "DELETE":
            bucket = creds.bucket
            self.objects[bucket] = self.objects[bucket][1:]
            self._deleted(1)
            return 204, ""
        assert (method, rest) == ("POST", "delete"), (method, path)
        self.posts.append((bucket, body, tuple(headers)))
        keys = [html.unescape(k) for k in re.findall(r"<Key>([^<]*)</Key>", body)]
        failed = [k for k in keys if k in self.errors]
        self.objects[bucket] = [k for k in self.objects[bucket] if k not in keys or k in failed]
        self._deleted(len(keys) - len(failed))
        errors = "".join(
            "<Error><Key>%s</Key><Code>AccessDenied</Code><Message>no</Message></Error>" % k
            for k in failed
        )
        return 200, "<DeleteResult>%s</DeleteResult>" % errors


def _keys(n):
    return ["s/store/_default/c/v/%04d.enc" % i for i in range(n)]


def _run(monkeypatch, r2, argv=("--region", "us", "--yes"), audit_rc=0):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr(reset_bench, "_wipe_r2", REAL_WIPE_R2)
    monkeypatch.setattr(reset_bench, "_s3", r2)
    audited: list[str] = []

    def audit(_auth, _r2, region):
        audited.append(region)
        return audit_rc

    monkeypatch.setattr(reset_bench, "_audit_after_wipe", audit, raising=False)
    return reset_bench.main(list(argv)), asked, audited


# --- the stop


@pytest.mark.parametrize(("sig", "name"), [(signal.SIGTERM, "SIGTERM"), (signal.SIGINT, "SIGINT")])
@pytest.mark.usefixtures("marker_dir")
def test_a_signal_after_k_deletes_stops_with_a_partial_line_and_a_marker(
    monkeypatch, capsys, fallback_handler, sig, name
):
    r2 = FakeR2(_keys(2500), kill_after=1, sig=sig)
    try:
        rc, _asked, audited = _run(monkeypatch, r2)
    except KilledError:
        pytest.fail("the %s reached reset_bench with no handler of its own" % name)
    err = capsys.readouterr().err
    assert rc == 128 + sig
    assert re.search(
        r"^PARTIAL 1000 of 2500 deleted from configs-bench-us .*%s" % name, err, re.MULTILINE
    ), err
    # the stop came between batches: the rest is still there, the audit bucket untouched
    assert len(r2.objects[BUCKET]) == 1500
    assert r2.objects[AUDIT_BUCKET] == ["a/1", "a/2"]
    assert audited == []
    marker = config_blob_audit.read_marker("us")
    assert marker is not None
    assert marker["state"] == "stopped"
    assert marker["buckets"][BUCKET] == {"deleted": 1000, "of": 2500}
    assert name in marker["reason"]
    assert "bench has been reset" not in err
    # the handlers are put back
    assert signal.getsignal(signal.SIGTERM) is fallback_handler


@pytest.mark.usefixtures("marker_dir", "fallback_handler")
def test_deploy_bench_and_the_restore_hint_refuse_while_the_marker_exists(monkeypatch, capsys):
    try:
        rc, _asked, _audited = _run(monkeypatch, FakeR2(_keys(2500), kill_after=1))
    except KilledError:
        pytest.fail("the SIGTERM reached reset_bench with no handler of its own")
    assert rc == 128 + signal.SIGTERM
    capsys.readouterr()
    resolved: list[str] = []
    monkeypatch.setattr(deploy_bench.cf_auth, "resolve", resolved.append)
    monkeypatch.setattr(
        deploy_bench,
        "_reexec_under_profile",
        lambda *_a: pytest.fail("deploy_bench went on to its profile"),
    )
    assert deploy_bench.main(["--region", "us"]) == 2
    err = capsys.readouterr().err
    assert "deploy_bench refuses" in err
    assert "bench-us-partial-wipe.json" in err
    assert "config_blob_audit --region us --bench" in err
    assert resolved == []
    hint = "\n".join(deploy_bench.restore_hint("00000da0-0000001c-00005130-ff203ab8aa", "us"))
    assert "time-travel restore" not in hint
    assert "bench-us-partial-wipe.json" in hint
    assert "config_blob_audit --region us --bench" in hint
    # control: another region's deploy and restore hint are not held by this marker
    assert config_blob_audit.marker_refusal("eu", "deploy_bench") is None
    other = "\n".join(deploy_bench.restore_hint("00000da0-0000001c-00005130-ff203ab8aa", "eu"))
    assert "time-travel restore" in other


@pytest.mark.usefixtures("marker_dir")
def test_the_marker_is_written_before_the_d1_is_touched(monkeypatch):
    seen: list[dict | None] = []
    r2 = FakeR2(_keys(3))
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr(reset_bench, "_wipe_r2", REAL_WIPE_R2)
    monkeypatch.setattr(reset_bench, "_s3", r2)
    monkeypatch.setattr(reset_bench, "_audit_after_wipe", lambda *_a: 0, raising=False)
    monkeypatch.setattr(
        reset_bench, "_wipe_d1", lambda *_a, **_k: seen.append(config_blob_audit.read_marker("us"))
    )
    assert reset_bench.main(["--region", "us", "--yes"]) == 0
    assert seen
    assert seen[0] is not None
    assert seen[0]["state"] == "running"
    assert seen[0]["phase"] == "d1"
    # a finished wipe whose audit passed removes it
    assert config_blob_audit.read_marker("us") is None


@pytest.mark.usefixtures("marker_dir", "fallback_handler")
def test_a_stop_during_the_d1_wipe_deletes_no_object_and_keeps_the_marker(monkeypatch, capsys):
    r2 = FakeR2(_keys(5))
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr(reset_bench, "_wipe_r2", REAL_WIPE_R2)
    monkeypatch.setattr(reset_bench, "_s3", r2)
    monkeypatch.setattr(
        reset_bench, "_wipe_d1", lambda *_a, **_k: os.kill(os.getpid(), signal.SIGTERM)
    )
    try:
        rc = reset_bench.main(["--region", "us", "--yes"])
    except KilledError:
        pytest.fail("the SIGTERM reached reset_bench with no handler of its own")
    assert rc == 128 + signal.SIGTERM
    assert len(r2.objects[BUCKET]) == 5
    assert re.search(
        r"^PARTIAL 0 objects deleted: the D1 wipe", capsys.readouterr().err, re.MULTILINE
    )
    marker = config_blob_audit.read_marker("us")
    assert marker is not None
    assert marker["phase"] == "d1"
    assert marker["state"] == "stopped"


@pytest.mark.usefixtures("marker_dir")
def test_a_failed_batch_names_the_count_and_keeps_the_marker(monkeypatch, capsys):
    keys = _keys(1500)
    r2 = FakeR2(keys, errors=[keys[1200]])
    rc, _asked, audited = _run(monkeypatch, r2)
    err = capsys.readouterr().err
    assert rc == 1
    assert re.search(r"^PARTIAL 1499 of 1500 deleted from configs-bench-us", err, re.MULTILINE), err
    assert keys[1200] in err
    assert "AccessDenied" in err
    assert audited == []
    marker = config_blob_audit.read_marker("us")
    assert marker is not None
    assert marker["state"] == "failed"


@pytest.mark.usefixtures("marker_dir")
def test_a_finished_wipe_runs_the_audit_last_and_clears_the_marker(monkeypatch, capsys):
    r2 = FakeR2(_keys(2500))
    rc, _asked, audited = _run(monkeypatch, r2)
    assert rc == 0, capsys.readouterr().err
    assert r2.objects == {BUCKET: [], AUDIT_BUCKET: []}
    assert audited == ["us"]
    assert config_blob_audit.read_marker("us") is None
    assert "bench has been reset" in capsys.readouterr().err


@pytest.mark.usefixtures("marker_dir")
def test_a_wipe_whose_audit_finds_dangling_rows_keeps_the_marker_and_fails(monkeypatch, capsys):
    rc, _asked, audited = _run(
        monkeypatch, FakeR2(_keys(3)), ("--region", "us", "--yes", "--r2-only"), 1
    )
    err = capsys.readouterr().err
    assert rc == 1
    assert audited == ["us"]
    assert "bench has been reset" not in err
    marker = config_blob_audit.read_marker("us")
    assert marker is not None
    assert marker["state"] == "audit-failed"


# --- the batches


@pytest.mark.usefixtures("marker_dir")
def test_the_delete_goes_in_batches_of_at_most_1000_with_a_content_md5(monkeypatch):
    keys = [*_keys(2499), "s/odd/<a & b>.enc"]
    r2 = FakeR2(keys)
    rc, _asked, _audited = _run(monkeypatch, r2)
    assert rc == 0
    config_posts = [p for p in r2.posts if p[0] == BUCKET]
    assert [len(re.findall(r"<Object>", body)) for _b, body, _h in config_posts] == [
        1000,
        1000,
        500,
    ]
    for _bucket, body, headers in config_posts:
        assert body.startswith('<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>')
        md5 = base64.b64encode(hashlib.md5(body.encode(), usedforsecurity=False).digest()).decode()
        assert "Content-MD5: %s" % md5 in headers
    assert "<Key>s/odd/&lt;a &amp; b&gt;.enc</Key>" in config_posts[-1][1]


def test_a_delete_answer_that_is_not_a_delete_result_is_a_failure(monkeypatch):
    monkeypatch.setattr(reset_bench, "_s3", lambda *_a, **_k: (200, "<html>proxy</html>"))
    creds = type("C", (), {"bucket": BUCKET})()
    with pytest.raises(reset_bench.ResetError, match="not a DeleteResult"):
        reset_bench._delete_batch(creds, ["k"])


@pytest.mark.usefixtures("marker_dir", "fallback_handler")
def test_a_stop_during_the_audit_does_not_call_the_bench_reset(monkeypatch, capsys):
    asked: list[tuple] = []
    _world(monkeypatch, ARMED, asked)
    monkeypatch.setattr(reset_bench, "_wipe_r2", REAL_WIPE_R2)
    monkeypatch.setattr(reset_bench, "_s3", FakeR2(_keys(3)))

    def audit(*_a):
        os.kill(os.getpid(), signal.SIGTERM)
        return 0

    monkeypatch.setattr(reset_bench, "_audit_after_wipe", audit)
    try:
        rc = reset_bench.main(["--region", "us", "--yes"])
    except KilledError:
        pytest.fail("the SIGTERM reached reset_bench with no handler of its own")
    assert rc == 128 + signal.SIGTERM
    assert "bench has been reset" not in capsys.readouterr().err
    marker = config_blob_audit.read_marker("us")
    assert marker is not None
    assert marker["state"] == "stopped"
    assert marker["phase"] == "audit"

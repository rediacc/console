"""`rediacc_ci.deploy.upload_mobile_to_r2`: the unsigned mobile builds and their SHA-256 files on R2 (box MO8).

Nothing reaches R2 here: the aws calls are recorded through a monkeypatched `awscli.run`, and the builds are scratch files.
"""

from __future__ import annotations

import hashlib
import re
import subprocess
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.deploy import upload_mobile_to_r2 as up
from rediacc_ci.well_known import RELEASES_BUCKET

if TYPE_CHECKING:  # pragma: no cover - annotation only
    import pathlib

    import pytest


def _build(tmp_path: pathlib.Path, name: str, body: bytes = b"build-bytes") -> pathlib.Path:
    path = tmp_path / name
    path.write_bytes(body)
    return path


def _record(monkeypatch: pytest.MonkeyPatch, rc: int = 0) -> list[list[str]]:
    calls: list[list[str]] = []

    def fake(argv: list[str], **_kw: object) -> subprocess.CompletedProcess[str]:
        calls.append(list(argv))
        return subprocess.CompletedProcess(argv, rc, "", "")

    monkeypatch.setattr(up.awscli, "run", fake)
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "https://r2.example.invalid")
    monkeypatch.delenv("RELEASES_BUCKET", raising=False)
    return calls


def test_each_build_goes_up_before_its_checksum(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record(monkeypatch)
    apk = _build(tmp_path, "rediacc-android-debug.apk")
    aab = _build(tmp_path, "rediacc-android-unsigned.aab", b"other")
    assert up.main([str(apk), str(aab)]) == 0
    dests = [c[4] for c in calls]
    assert dests == [
        f"s3://{RELEASES_BUCKET}/mobile/edge/rediacc-android-debug.apk",
        f"s3://{RELEASES_BUCKET}/mobile/edge/rediacc-android-debug.apk.sha256",
        f"s3://{RELEASES_BUCKET}/mobile/edge/rediacc-android-unsigned.aab",
        f"s3://{RELEASES_BUCKET}/mobile/edge/rediacc-android-unsigned.aab.sha256",
    ]
    assert all("--cache-control" in c and "no-cache" in c for c in calls)


def test_the_checksum_file_is_sha256sum_format(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _record(monkeypatch)
    body = b"simulator zip"
    zipped = _build(tmp_path, "rediacc-ios-simulator.zip", body)
    assert up.main([str(zipped)]) == 0
    line = (tmp_path / "rediacc-ios-simulator.zip.sha256").read_text(encoding="utf-8")
    assert line == "%s  rediacc-ios-simulator.zip\n" % hashlib.sha256(body).hexdigest()


def test_an_unknown_name_is_refused_before_any_upload(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record(monkeypatch)
    good = _build(tmp_path, "rediacc-android-debug.apk")
    bad = _build(tmp_path, "app-debug.apk")
    assert up.main([str(good), str(bad)]) == 1
    assert calls == []


def test_an_empty_build_is_refused(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _record(monkeypatch)
    empty = _build(tmp_path, "rediacc-android-debug.apk", b"")
    assert up.main([str(empty)]) == 1
    assert calls == []


def test_no_files_and_no_endpoint_are_refused(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record(monkeypatch)
    assert up.main([]) == 1
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "")
    assert up.main([str(_build(tmp_path, "rediacc-android-debug.apk"))]) == 1
    assert calls == []


def test_a_failed_upload_stops_the_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record(monkeypatch, rc=7)
    apk = _build(tmp_path, "rediacc-android-debug.apk")
    aab = _build(tmp_path, "rediacc-android-unsigned.aab")
    assert up.main([str(apk), str(aab)]) == 7
    assert len(calls) == 1


def test_the_dry_run_uploads_nothing(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record(monkeypatch)
    monkeypatch.setenv("CLOUDFLARE_R2_ENDPOINT", "")
    assert up.main(["--dry-run", str(_build(tmp_path, "rediacc-android-debug.apk"))]) == 0
    assert calls == []


def test_the_www_reader_lists_the_same_three_names() -> None:
    reader = (paths.repo_root() / "packages/www/src/utils/mobile-builds.ts").read_text(
        encoding="utf-8"
    )
    named = re.findall(r"file: '([^']+)'", reader)
    assert tuple(named) == up.ARTIFACTS


def test_the_workflows_publish_the_same_names() -> None:
    root = paths.repo_root() / ".github" / "workflows"
    text = (root / "ci-mobile-android.yml").read_text(encoding="utf-8") + (
        root / "ci-mobile-ios.yml"
    ).read_text(encoding="utf-8")
    for name in up.ARTIFACTS:
        assert "$MOBILE_DIR/%s" % name in text, name

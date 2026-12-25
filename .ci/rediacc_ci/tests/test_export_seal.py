"""The Python side of the sealed D1 export (agent/plans/PLAN-d1-recovery-readiness.md box DR2, Design 3).

`export_seal` drives `scripts/ops/d1-export-seal.ts` through argv lists; these tests run the real CLI against the
committed TEST recipients, so the exit codes the wrapper reads are the CLI's own. `backup_d1.export_sealed` is driven
with a fake wrangler export and a fake upload.
"""

from __future__ import annotations

import base64
import hashlib
import json
import pathlib
import stat
import subprocess

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import backup_d1, export_seal

ROOT = paths.repo_root()
FIXTURE = ROOT / "packages/shared/src/backup/__tests__/fixtures/export-seal/vector.json"
RECIPIENTS = ROOT / ".ci/rediacc_ci/tests/fixtures/export_seal/test-recipients.json"
REAL_RECIPIENTS = ROOT / export_seal.RECIPIENTS_REL


def _vector_key_pem(index: int) -> str:
    """The PKCS#8 PEM of a throwaway fixture key (the same keys the committed recipients file pins)."""
    b64 = json.loads(FIXTURE.read_text())["recipients"][index]["privateKeyPkcs8Base64"]
    return "-----BEGIN PRIVATE KEY-----\n%s\n-----END PRIVATE KEY-----\n" % b64


def test_the_committed_recipients_are_two_real_keys() -> None:
    assert len(json.loads(REAL_RECIPIENTS.read_text())["recipients"]) >= 2
    assert not export_seal.holds_test_keys(REAL_RECIPIENTS)
    assert export_seal.main(["--check-recipients"]) == 0


def test_the_test_recipients_are_marked_and_check_clean() -> None:
    doc = json.loads(RECIPIENTS.read_text())
    assert len(doc["recipients"]) >= 2
    assert all(r.get("test") is True for r in doc["recipients"])
    assert export_seal.check_recipients(RECIPIENTS) == []
    assert export_seal.main(["--check-recipients", "--allow-test", str(RECIPIENTS)]) == 0


def test_check_recipients_refuses_the_public_test_keys(capsys: pytest.CaptureFixture[str]) -> None:
    assert export_seal.main(["--check-recipients", str(RECIPIENTS)]) == 1
    assert "test key" in capsys.readouterr().err


def test_a_public_test_key_is_known_without_its_mark(tmp_path: pathlib.Path) -> None:
    doc = json.loads(RECIPIENTS.read_text())
    for r in doc["recipients"]:
        del r["test"]
    path = tmp_path / "unmarked.json"
    path.write_text(json.dumps(doc))
    assert export_seal.holds_test_keys(path)
    assert export_seal.main(["--check-recipients", str(path)]) == 1


def test_real_recipients_are_no_test_keys(tmp_path: pathlib.Path) -> None:
    doc: dict[str, list[dict[str, str]]] = {"recipients": []}
    for i in range(2):
        der = export_seal.SPKI_X25519_PREFIX + bytes([i + 1]) * 32
        doc["recipients"].append(
            {
                "name": "real-%d" % i,
                "spki": base64.b64encode(der).decode(),
                "fingerprint": hashlib.sha256(der).hexdigest()[:16],
            }
        )
    path = tmp_path / "real.json"
    path.write_text(json.dumps(doc))
    assert not export_seal.holds_test_keys(path)
    assert export_seal.main(["--check-recipients", str(path)]) == 0


def test_check_recipients_refuses_one_recipient(tmp_path: pathlib.Path) -> None:
    doc = json.loads(RECIPIENTS.read_text())
    doc["recipients"] = doc["recipients"][:1]
    path = tmp_path / "one.json"
    path.write_text(json.dumps(doc))
    assert export_seal.check_recipients(path)
    assert export_seal.main(["--check-recipients", str(path)]) != 0


def test_check_recipients_refuses_a_fingerprint_that_does_not_match(tmp_path: pathlib.Path) -> None:
    doc = json.loads(RECIPIENTS.read_text())
    doc["recipients"][0]["fingerprint"] = doc["recipients"][1]["fingerprint"]
    path = tmp_path / "swapped.json"
    path.write_text(json.dumps(doc))
    problems = export_seal.check_recipients(path)
    assert any("does not match" in p for p in problems)
    assert export_seal.main(["--check-recipients", str(path)]) != 0


def test_seal_refuses_a_mismatched_recipients_file(tmp_path: pathlib.Path) -> None:
    doc = json.loads(RECIPIENTS.read_text())
    doc["recipients"][0]["fingerprint"] = "00" * 8
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(doc))
    plain = tmp_path / "x.sql"
    plain.write_text("INSERT INTO t VALUES (1);\n")
    with pytest.raises(export_seal.SealError):
        export_seal.seal(plain, tmp_path / "x.rdx", bad, database="d", bookmark="b")
    assert not (tmp_path / "x.rdx").exists()


def test_seal_and_open_round_trip_with_the_key_on_stdin(tmp_path: pathlib.Path) -> None:
    plain = tmp_path / "db.sql"
    plain.write_bytes(b"INSERT INTO users VALUES ('a@example.test');\n" * 100)
    rdx = tmp_path / "db.rdx"
    summary = export_seal.seal(plain, rdx, RECIPIENTS, database="account-eu", bookmark="bm-1")
    assert summary.sha256 == export_seal.sha256_file(rdx)
    assert summary.bookmark == "bm-1"
    assert len(summary.recipients) == 2
    out = tmp_path / "back.sql"
    export_seal.open_(rdx, out, _vector_key_pem(1))
    assert out.read_bytes() == plain.read_bytes()


def test_open_with_a_wrong_key_leaves_nothing(tmp_path: pathlib.Path) -> None:
    plain = tmp_path / "db.sql"
    plain.write_text("x\n")
    rdx = tmp_path / "db.rdx"
    export_seal.seal(plain, rdx, RECIPIENTS, database="d", bookmark="b")
    wrong = subprocess.run(
        ["openssl", "genpkey", "-algorithm", "X25519"], capture_output=True, text=True, check=True
    ).stdout
    with pytest.raises(export_seal.SealError) as info:
        export_seal.open_(rdx, tmp_path / "out.sql", wrong)
    assert info.value.rc == export_seal.EXIT_REFUSED
    assert "PRIVATE KEY" not in str(info.value)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["db.rdx", "db.sql"]


# ------------------------------------------------------------ backup_d1.export_sealed


class FakeExport:
    def __init__(self, payload: bytes | None, rc: int = 0) -> None:
        self.payload = payload
        self.rc = rc
        self.seen: list[pathlib.Path] = []

    def __call__(self, _env: dict[str, str], _db: str, out_file: str, *, quiet: bool) -> int:
        assert quiet, "a sealed export never echoes wrangler output"
        path = pathlib.Path(out_file)
        self.seen.append(path)
        mode = stat.S_IMODE(path.parent.stat().st_mode)
        assert mode == 0o700, oct(mode)
        if self.payload is not None:
            path.write_bytes(self.payload)
        return self.rc


def test_export_sealed_keeps_only_the_rdx(tmp_path: pathlib.Path) -> None:
    fake = FakeExport(b"INSERT INTO users VALUES ('secret-row');\n")
    uploads: list[tuple[str, str, pathlib.Path]] = []
    rec = backup_d1.export_sealed(
        {},
        "account-eu",
        "bm-7",
        tmp_path / "backups",
        region="eu",
        recipients=RECIPIENTS,
        stage_root=tmp_path / "shm",
        export=fake,
        upload=lambda bucket, key, path: uploads.append((bucket, key, path)),
    )
    files = [p for p in (tmp_path / "backups").rglob("*") if p.is_file()]
    assert [p.suffix for p in files] == [".rdx"]
    assert not fake.seen[0].exists()
    assert not any((tmp_path / "shm").iterdir())
    assert uploads == [("d1-exports-eu", rec.object_key, files[0])]
    assert rec.bookmark == "bm-7"
    assert rec.sha256 == export_seal.sha256_file(files[0])
    assert rec.uploaded is True
    assert len(rec.recipients) == 2


@pytest.mark.parametrize(("payload", "rc"), [(b"partial", 1), (None, 0)])
def test_failed_export_leaves_no_plaintext(
    tmp_path: pathlib.Path, payload: bytes | None, rc: int
) -> None:
    fake = FakeExport(payload, rc)
    with pytest.raises(backup_d1.ExportError):
        backup_d1.export_sealed(
            {},
            "account-eu",
            "bm",
            tmp_path / "backups",
            region="eu",
            recipients=RECIPIENTS,
            stage_root=tmp_path / "shm",
            export=fake,
            upload=lambda *_: None,
        )
    assert not any((tmp_path / "shm").iterdir())
    assert not any(p.is_file() for p in (tmp_path / "backups").rglob("*"))


def test_failed_seal_leaves_no_plaintext(tmp_path: pathlib.Path) -> None:
    doc = json.loads(RECIPIENTS.read_text())
    doc["recipients"] = doc["recipients"][:1]
    one = tmp_path / "one.json"
    one.write_text(json.dumps(doc))
    fake = FakeExport(b"INSERT INTO users VALUES ('secret-row');\n")
    with pytest.raises(export_seal.SealError):
        backup_d1.export_sealed(
            {},
            "account-eu",
            "bm",
            tmp_path / "backups",
            region="eu",
            recipients=one,
            stage_root=tmp_path / "shm",
            export=fake,
            upload=lambda *_: None,
        )
    assert not fake.seen[0].exists()
    assert not any((tmp_path / "shm").iterdir())
    assert not any(p.is_file() for p in (tmp_path / "backups").rglob("*"))


def test_failed_upload_is_an_error_and_keeps_only_the_rdx(tmp_path: pathlib.Path) -> None:
    def boom(*_: object) -> None:
        raise backup_d1.ExportError("upload refused")

    with pytest.raises(backup_d1.ExportError):
        backup_d1.export_sealed(
            {},
            "account-eu",
            "bm",
            tmp_path / "backups",
            region="eu",
            recipients=RECIPIENTS,
            stage_root=tmp_path / "shm",
            export=FakeExport(b"row\n"),
            upload=boom,
        )
    assert not any((tmp_path / "shm").iterdir())
    assert [p.suffix for p in (tmp_path / "backups").rglob("*") if p.is_file()] == [".rdx"]


def test_bucket_per_region() -> None:
    assert backup_d1.export_bucket("eu") == ("d1-exports-eu", "eu")
    assert backup_d1.export_bucket("us") == ("d1-exports-us", None)
    assert backup_d1.export_bucket("asia") == ("d1-exports-asia", None)
    with pytest.raises(backup_d1.ExportError):
        backup_d1.export_bucket("mars")

"""The signed CLI release manifest (box UM2 of agent/plans/PLAN-fu-signed-updates.md): the ML-DSA-65 primitives, the signer, and the edge and stable manifest checks that refuse an unsigned manifest.

THE ORACLE IS NODE. The vectors below were made with Node 26's WebCrypto ML-DSA-65 (the implementation `packages/shared/src/config-crypto/mldsa65.ts` runs on): the public key of the seed 0x00..0x1f, a Node signature over `MESSAGE` under `CONTEXT`, and the hash of the deterministic signature `rediacc_ci.release.mldsa65` makes (Node verified it when the vectors were written). No Node runs here.

Both checks run in process against a fake `curl` first on PATH, the seam their differential tests use, so no request reaches releases.rediacc.com; `PINNED_KEYS` is replaced by the test key where a signed manifest must pass.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import stat
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.release import (
    check_edge_manifest,
    check_stable_manifest,
    local,
    mldsa65,
    sign_manifest,
)
from rediacc_ci.well_known import GH_ORIGIN, GH_REPO, RELEASE_MANIFEST_CONTEXT, RELEASES_ORIGIN

if TYPE_CHECKING:
    import pathlib

SEED = bytes(range(32))
CONTEXT = RELEASE_MANIFEST_CONTEXT.encode()
MESSAGE = b'{"keyId":"x","version":"1.2.3"}'
# SHA-256 of the public key Node derives from SEED.
NODE_PUBLIC_KEY_SHA256 = "d666806e11cee19a7c989f7445f90dd419cf4d2d51db8c0fdb4c0f0a542238c9"
# SHA-256 of `mldsa65.sign(SEED, MESSAGE, CONTEXT, rnd=bytes(32))`, which Node verified.
DETERMINISTIC_SIGNATURE_SHA256 = "6b9f951616e7149106bcd36dbe273c14ed254b201bd627bc9d841dbe91668dc8"
# Node's (hedged) signature over MESSAGE under CONTEXT with SEED's key.
NODE_SIGNATURE = (
    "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"
    "AAAABAkVFhoj"
)
PRODUCTION_KEY_ID = "33aae8135d84c062"

FAKE_CURL = """#!{python}
import sys
sys.stdout.write({body!r})
sys.exit({rc})
"""

UNSIGNED: dict[str, object] = {
    "version": "1.2.3",
    "releaseDate": "2026-12-19T00:00:00Z",
    "releaseNotesUrl": "%s/%s/releases/tag/v1.2.3" % (GH_ORIGIN, GH_REPO),
    "commit": "0123456789abcdef0123456789abcdef01234567",
    "binaries": {
        "linux-x64": {
            "url": "%s/cli/v1.2.3/rdc-linux-x64" % RELEASES_ORIGIN,
            "sha256": "ab" * 32,
        }
    },
}


@pytest.fixture(scope="module")
def test_public_key() -> bytes:
    return mldsa65.public_key(SEED)


@pytest.fixture(scope="module")
def test_keys(test_public_key: bytes) -> dict[str, str]:
    return {mldsa65.key_id(test_public_key): base64.b64encode(test_public_key).decode("ascii")}


@pytest.fixture(scope="module")
def signed_manifest(test_keys: dict[str, str]) -> dict[str, object]:
    return sign_manifest.sign_data(UNSIGNED, SEED, keys=test_keys)


@pytest.fixture
def pinned_test_key(monkeypatch: pytest.MonkeyPatch, test_keys: dict[str, str]) -> None:
    monkeypatch.setattr(sign_manifest, "PINNED_KEYS", test_keys)


def serve(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, body: str, rc: int = 0) -> None:
    """Puts a fake `curl` that prints `body` and exits `rc` first on PATH."""
    bindir = tmp_path / "fakebin"
    bindir.mkdir(exist_ok=True)
    script = bindir / "curl"
    script.write_text(FAKE_CURL.format(python=sys.executable, body=body, rc=rc))
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", "%s:%s" % (bindir, "/usr/bin:/bin"))


def run_check(
    module, tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, **env: str
) -> tuple[int, str]:
    """`module.main([])` with a fresh GITHUB_OUTPUT; returns the exit code and what it wrote there."""
    output = tmp_path / "github-output"
    output.write_text("")
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    rc = module.main([])
    return rc, output.read_text()


def resigned_envelope(
    fields: dict[str, object], payload: bytes, key_id: str, context: bytes = CONTEXT
) -> dict[str, object]:
    """`fields` with a `signed` member over an arbitrary payload, for the refusals a correct signer never produces."""
    signature = mldsa65.sign(SEED, payload, context, rnd=bytes(32))
    return {
        **fields,
        "signed": {
            "algorithm": "ML-DSA-65",
            "keyId": key_id,
            "payload": base64.b64encode(payload).decode("ascii"),
            "signature": base64.b64encode(signature).decode("ascii"),
        },
    }


# --------------------------------------------------------------------------- ML-DSA-65 against Node


def test_the_public_key_of_a_seed_is_the_one_node_derives(test_public_key: bytes) -> None:
    assert len(test_public_key) == mldsa65.PUBLIC_KEY_BYTES == 1952
    assert hashlib.sha256(test_public_key).hexdigest() == NODE_PUBLIC_KEY_SHA256


def test_a_node_signature_verifies_and_every_change_to_it_does_not(test_public_key: bytes) -> None:
    signature = base64.b64decode(NODE_SIGNATURE)
    assert len(signature) == mldsa65.SIGNATURE_BYTES == 3309
    assert mldsa65.verify(test_public_key, MESSAGE, signature, CONTEXT)
    flipped = bytearray(signature)
    flipped[100] ^= 1
    assert not mldsa65.verify(test_public_key, MESSAGE, bytes(flipped), CONTEXT)
    assert not mldsa65.verify(test_public_key, MESSAGE + b" ", signature, CONTEXT)
    assert not mldsa65.verify(test_public_key, MESSAGE, signature, b"rediacc/model/v1")
    assert not mldsa65.verify(test_public_key, MESSAGE, signature[:-1], CONTEXT)
    other = mldsa65.public_key(bytes(32))
    assert not mldsa65.verify(other, MESSAGE, signature, CONTEXT)


def test_a_signature_made_here_is_the_one_node_verified(test_public_key: bytes) -> None:
    signature = mldsa65.sign(SEED, MESSAGE, CONTEXT, rnd=bytes(32))
    assert hashlib.sha256(signature).hexdigest() == DETERMINISTIC_SIGNATURE_SHA256
    assert mldsa65.verify(test_public_key, MESSAGE, signature, CONTEXT)
    hedged = mldsa65.sign(SEED, MESSAGE, CONTEXT)
    assert hedged != signature
    assert mldsa65.verify(test_public_key, MESSAGE, hedged, CONTEXT)


def test_the_pinned_production_key_is_the_release_manifest_key() -> None:
    assert list(sign_manifest.PINNED_KEYS) == [PRODUCTION_KEY_ID]
    public = base64.b64decode(sign_manifest.PINNED_KEYS[PRODUCTION_KEY_ID], validate=True)
    assert mldsa65.key_id(public) == PRODUCTION_KEY_ID


# --------------------------------------------------------------------------- the signer and the verifier


def test_a_signed_manifest_keeps_its_fields_and_verifies(
    signed_manifest: dict[str, object], test_keys: dict[str, str]
) -> None:
    key_id = next(iter(test_keys))
    assert {k: v for k, v in signed_manifest.items() if k != "signed"} == UNSIGNED
    envelope = signed_manifest["signed"]
    assert isinstance(envelope, dict)
    assert sorted(envelope) == ["algorithm", "keyId", "payload", "signature"]
    assert envelope["keyId"] == key_id
    payload = sign_manifest.verify_data(signed_manifest, keys=test_keys)
    assert payload == {**UNSIGNED, "keyId": key_id}
    text = sign_manifest.render(signed_manifest)
    assert text.startswith('{\n  "version": "1.2.3",\n')
    assert text.endswith("}\n")
    assert sign_manifest.verify_text(text, keys=test_keys) == payload


def test_an_unsigned_manifest_is_refused(test_keys: dict[str, str]) -> None:
    with pytest.raises(sign_manifest.ManifestError, match="unsigned"):
        sign_manifest.verify_data(UNSIGNED, keys=test_keys)


def test_a_manifest_signed_by_an_unpinned_key_is_refused(
    signed_manifest: dict[str, object],
) -> None:
    with pytest.raises(sign_manifest.ManifestError, match="not pinned"):
        sign_manifest.verify_data(signed_manifest)


def test_a_binary_hash_rewritten_after_signing_is_refused(
    signed_manifest: dict[str, object], test_keys: dict[str, str]
) -> None:
    rewritten = json.loads(json.dumps(signed_manifest))
    rewritten["binaries"]["linux-x64"]["sha256"] = "cd" * 32
    with pytest.raises(
        sign_manifest.ManifestError, match="differ from the signed payload: binaries"
    ):
        sign_manifest.verify_data(rewritten, keys=test_keys)
    rewritten = json.loads(json.dumps(signed_manifest))
    rewritten["extra"] = "x"
    with pytest.raises(sign_manifest.ManifestError, match="differ from the signed payload: extra"):
        sign_manifest.verify_data(rewritten, keys=test_keys)


def test_a_changed_payload_does_not_verify(
    signed_manifest: dict[str, object], test_keys: dict[str, str]
) -> None:
    forged = json.loads(json.dumps(signed_manifest))
    payload = json.loads(base64.b64decode(forged["signed"]["payload"]))
    payload["binaries"]["linux-x64"]["sha256"] = "cd" * 32
    forged["signed"]["payload"] = base64.b64encode(json.dumps(payload).encode()).decode()
    forged["binaries"]["linux-x64"]["sha256"] = "cd" * 32
    with pytest.raises(sign_manifest.ManifestError, match="does not verify"):
        sign_manifest.verify_data(forged, keys=test_keys)


def test_a_signature_for_another_purpose_or_key_id_is_refused(test_keys: dict[str, str]) -> None:
    key_id = next(iter(test_keys))
    payload = sign_manifest.payload_bytes(UNSIGNED, key_id)
    model = resigned_envelope(UNSIGNED, payload, key_id, context=b"rediacc/model/v1")
    with pytest.raises(sign_manifest.ManifestError, match="does not verify"):
        sign_manifest.verify_data(model, keys=test_keys)
    other_id = resigned_envelope(UNSIGNED, sign_manifest.payload_bytes(UNSIGNED, "0" * 16), key_id)
    with pytest.raises(sign_manifest.ManifestError, match="does not name key"):
        sign_manifest.verify_data(other_id, keys=test_keys)


def test_a_malformed_envelope_is_refused(
    signed_manifest: dict[str, object], test_keys: dict[str, str]
) -> None:
    for change, reason in (
        (lambda e: e.update(algorithm="Ed25519"), "signed with 'Ed25519'"),
        (lambda e: e.update(extra=1), "must hold exactly"),
        (lambda e: e.update(signature="not base64!"), "not base64"),
    ):
        broken = json.loads(json.dumps(signed_manifest))
        change(broken["signed"])
        with pytest.raises(sign_manifest.ManifestError, match=reason):
            sign_manifest.verify_data(broken, keys=test_keys)
    with pytest.raises(sign_manifest.ManifestError, match="not JSON"):
        sign_manifest.verify_text("{", keys=test_keys)


def test_signing_refuses_a_seed_whose_key_is_not_pinned() -> None:
    with pytest.raises(sign_manifest.ManifestError, match="is not a pinned release-manifest key"):
        sign_manifest.sign_data(UNSIGNED, SEED)


def test_signing_again_replaces_an_earlier_signature(
    signed_manifest: dict[str, object], test_keys: dict[str, str]
) -> None:
    rewritten = json.loads(json.dumps(signed_manifest))
    rewritten["binaries"]["linux-x64"]["sha256"] = "cd" * 32
    again = sign_manifest.sign_data(rewritten, SEED, keys=test_keys)
    payload = sign_manifest.verify_data(again, keys=test_keys)
    assert payload["binaries"] == rewritten["binaries"]


def test_the_seed_file_must_be_private_and_hold_a_seed(tmp_path: pathlib.Path) -> None:
    seed_file = tmp_path / "seed"
    seed_file.write_text(base64.b64encode(SEED).decode() + "\n")
    seed_file.chmod(0o644)
    with pytest.raises(sign_manifest.ManifestError, match="must be 0600"):
        sign_manifest.read_seed_file(str(seed_file))
    seed_file.chmod(0o600)
    assert sign_manifest.read_seed_file(str(seed_file)) == SEED
    seed_file.write_text("c2VjcmV0LXNlZWQtdGV4dA==")
    with pytest.raises(sign_manifest.ManifestError) as refused:
        sign_manifest.read_seed_file(str(seed_file))
    assert "c2VjcmV0" not in str(refused.value)


def test_the_store_seed_is_read_into_a_private_file_that_is_removed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[str] = []

    def fake_bao(argv: list[str]) -> int:
        assert argv[:4] == ["get", sign_manifest.STORE_NAME, "--as", "admin"]
        path = argv[argv.index("--to-file") + 1]
        seen.append(path)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT, 0o600)
        os.write(fd, base64.b64encode(SEED))
        os.close(fd)
        return 0

    monkeypatch.setattr(sign_manifest.bao_env, "main", fake_bao)
    assert sign_manifest.seed_from_store() == SEED
    assert seen
    assert not os.path.exists(seen[0])
    monkeypatch.setattr(sign_manifest.bao_env, "main", lambda _argv: 1)
    with pytest.raises(sign_manifest.ManifestError, match="OpenBao gave no"):
        sign_manifest.seed_from_store()


def test_the_sign_and_verify_verbs_rewrite_and_read_the_file(
    tmp_path: pathlib.Path, pinned_test_key: None, capsys: pytest.CaptureFixture[str]
) -> None:
    del pinned_test_key
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps(UNSIGNED, indent=2) + "\n")
    seed_file = tmp_path / "seed"
    seed_file.write_text(base64.b64encode(SEED).decode())
    seed_file.chmod(0o600)
    assert sign_manifest.main(["verify", "--manifest", str(manifest)]) == 1
    assert "unsigned" in capsys.readouterr().err
    assert (
        sign_manifest.main(["sign", "--manifest", str(manifest), "--seed-file", str(seed_file)])
        == 0
    )
    assert "signed" in capsys.readouterr().out
    assert stat.S_IMODE(manifest.stat().st_mode) == 0o644
    assert sign_manifest.main(["verify", "--manifest", str(manifest)]) == 0
    assert "verifies: v1.2.3" in capsys.readouterr().out
    assert [p.name for p in tmp_path.iterdir() if p.name.startswith(".manifest-")] == []


# --------------------------------------------------------------------------- the release run signs


def test_the_local_release_signs_the_manifest_before_any_copy_of_it() -> None:
    edge = local.plan(list(local.read_regions(paths.repo_root())))
    order = [step.id for step in edge]
    step = edge[order.index("sign-manifest")]
    assert step.argv[2:] == (
        "rediacc_ci.release.sign_manifest",
        "sign",
        "--manifest",
        "dist/cli/manifest.json",
        "--from-store",
    )
    assert (
        order.index("cli-manifest")
        < order.index("sign-manifest")
        < order.index("pages")
        < order.index("pages-manifest")
        < order.index("provenance")
        < order.index("upload-cli-r2")
    )


# --------------------------------------------------------------------------- the edge and stable checks


def test_the_edge_check_refuses_an_unsigned_manifest(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    serve(tmp_path, monkeypatch, json.dumps(UNSIGNED))
    rc, written = run_check(check_edge_manifest, tmp_path, monkeypatch)
    assert rc == 1
    assert written == ""
    assert "unsigned" in capsys.readouterr().err


def test_the_edge_check_reads_a_signed_manifest(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    signed_manifest: dict[str, object],
    pinned_test_key: None,
) -> None:
    del pinned_test_key
    serve(tmp_path, monkeypatch, sign_manifest.render(signed_manifest))
    rc, written = run_check(check_edge_manifest, tmp_path, monkeypatch)
    assert rc == 0
    assert written == "version=1.2.3\ndate=2026-12-19T00:00:00Z\nskip=false\n"
    assert capsys.readouterr().out == "Edge version: 1.2.3 (released: 2026-12-19T00:00:00Z)\n"


def test_the_edge_check_refuses_a_manifest_rewritten_after_signing(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    signed_manifest: dict[str, object],
    pinned_test_key: None,
) -> None:
    del pinned_test_key
    rewritten = json.loads(json.dumps(signed_manifest))
    rewritten["binaries"]["linux-x64"]["sha256"] = "cd" * 32
    serve(tmp_path, monkeypatch, json.dumps(rewritten))
    rc, written = run_check(check_edge_manifest, tmp_path, monkeypatch)
    assert (rc, written) == (1, "")
    assert "differ from the signed payload" in capsys.readouterr().err


def test_the_edge_check_still_prints_null_for_a_signed_manifest_without_a_date(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    test_keys: dict[str, str],
    pinned_test_key: None,
) -> None:
    del pinned_test_key
    undated = {k: v for k, v in UNSIGNED.items() if k != "releaseDate"}
    serve(tmp_path, monkeypatch, json.dumps(sign_manifest.sign_data(undated, SEED, keys=test_keys)))
    rc, written = run_check(check_edge_manifest, tmp_path, monkeypatch)
    assert rc == 0
    assert written == "version=1.2.3\ndate=null\nskip=false\n"


def test_a_missing_edge_manifest_still_skips(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    serve(tmp_path, monkeypatch, "", rc=22)
    assert run_check(check_edge_manifest, tmp_path, monkeypatch) == (0, "skip=true\n")


def test_the_stable_check_never_takes_an_unsigned_manifest_as_current(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    serve(tmp_path, monkeypatch, json.dumps(UNSIGNED))
    rc, written = run_check(check_stable_manifest, tmp_path, monkeypatch, EDGE_VERSION="1.2.3")
    assert rc == 0
    assert written == "version=1.2.3\nsame=false\n"
    assert "unsigned" in capsys.readouterr().err


def test_the_stable_check_takes_a_signed_manifest_of_the_edge_version_as_current(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    signed_manifest: dict[str, object],
    pinned_test_key: None,
) -> None:
    del pinned_test_key
    serve(tmp_path, monkeypatch, sign_manifest.render(signed_manifest))
    rc, written = run_check(check_stable_manifest, tmp_path, monkeypatch, EDGE_VERSION="1.2.3")
    assert (rc, written) == (0, "version=1.2.3\nsame=true\n")
    assert capsys.readouterr().err == ""


def test_the_stable_check_says_nothing_of_an_older_unsigned_manifest(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    serve(tmp_path, monkeypatch, json.dumps(UNSIGNED))
    rc, written = run_check(check_stable_manifest, tmp_path, monkeypatch, EDGE_VERSION="1.2.4")
    assert (rc, written) == (0, "version=1.2.3\nsame=false\n")
    assert capsys.readouterr().err == ""

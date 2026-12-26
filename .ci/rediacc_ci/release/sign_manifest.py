"""Signs the CLI release manifest (`manifest.json`, the file `rdc update` reads) with the release-manifest ML-DSA-65 key, and verifies a signed one against the pinned key (box UM2 of agent/plans/PLAN-fu-signed-updates.md).

    PYTHONPATH=.ci python3 -m rediacc_ci.release.sign_manifest sign --manifest dist/cli/manifest.json --from-store
    PYTHONPATH=.ci python3 -m rediacc_ci.release.sign_manifest sign --manifest PATH --seed-file PATH
    PYTHONPATH=.ci python3 -m rediacc_ci.release.sign_manifest verify --manifest PATH

THE FORMAT. A signed manifest keeps every field `rediacc_ci.build.generate_cli_manifest` writes (`version`, `releaseDate`, `releaseNotesUrl`, `commit`, `binaries`), so a client from before UM1 reads it as it always has, and adds one member beside them:

    "signed": {
      "algorithm": "ML-DSA-65",
      "keyId": "<16 hex>",
      "payload": "<base64 of the exact bytes signed>",
      "signature": "<base64 of the 3309-byte ML-DSA-65 signature>"
    }

The payload is the JSON of those same fields plus `keyId`, the signing key's id inside the signed bytes (S6 of agent/plans/PLAN-post-quantum.md), signed as is under the FIPS 204 context `rediacc/release-manifest/v1`. A verifier checks the signature over the decoded payload against the pinned key `keyId` names, requires the payload's own `keyId` to be that key's id, and takes the version and every binary hash from the payload only. The payload travels as bytes, so no verifier has to reproduce a JSON serialisation, and every copy of the manifest (the pages bundle, `cli/<channel>/`, the channel snapshot, the stable promotion) carries its signature with it.

THE FIELDS AGREE. `verify_data` also requires the unsigned fields to equal the payload's, so a client from before UM1 and a verifying client read the same release. A manifest changed after signing (a field rewritten, added or dropped) is refused until it is signed again; `sign` drops an earlier `signed` member and signs the fields as they now stand.

THE KEY. The private half is the base64 32-byte seed in OpenBao `admin/RELEASE_MANIFEST_MLDSA65_PRIVATE_KEY`, readable with the local admin token only, so the manifest is signed by the local release (`rediacc_ci.release.local`, step `sign-manifest`); an edge release made by cd-stage.yml cannot read that entry and publishes an unsigned manifest, which `check_edge_manifest` refuses. `--from-store` reads the seed through `bao_env get --as admin --to-file` into a private temporary directory that is removed before the run ends; `--seed-file` takes a file only its owner may read. The public half is pinned in `PINNED_KEYS` (OpenBao `admin/RELEASE_MANIFEST_MLDSA65_PUBLIC_KEY`, key id 33aae8135d84c062), and `sign` refuses a seed whose key is not pinned there, since no check would accept its signature. No message ever carries the seed.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import sys
import tempfile
from typing import TYPE_CHECKING

from rediacc_ci.core import bao_env
from rediacc_ci.release import mldsa65
from rediacc_ci.well_known import RELEASE_MANIFEST_CONTEXT

if TYPE_CHECKING:
    from collections.abc import Mapping

SELF = "rediacc_ci.release.sign_manifest"
CONTEXT = RELEASE_MANIFEST_CONTEXT.encode()
SIGNED = "signed"
KEY_ID = "keyId"
ENVELOPE_FIELDS = ("algorithm", KEY_ID, "payload", "signature")
STORE_NAME = "RELEASE_MANIFEST_MLDSA65_PRIVATE_KEY"
SEED_FILE_MODE_MASK = 0o077

# Key id -> base64 raw ML-DSA-65 public key. A second key is added here before it signs anything, and an old one leaves only after no live manifest names it.
PINNED_KEYS: dict[str, str] = {
    "33aae8135d84c062": (
        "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"
    ),
}

_MISSING = object()


class ManifestError(Exception):
    """A manifest, seed or key that is refused; the message names why and never carries the seed."""


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _unb64(value: object, what: str) -> bytes:
    if not isinstance(value, str):
        raise ManifestError("%s is not a string" % what)
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ManifestError("%s is not base64" % what) from exc


def payload_bytes(fields: Mapping[str, object], key_id: str) -> bytes:
    """The bytes signed for `fields` under the key `key_id`: their JSON with `keyId` added, compact."""
    return json.dumps({**fields, KEY_ID: key_id}, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def _unsigned_fields(data: Mapping[str, object]) -> dict[str, object]:
    return {name: value for name, value in data.items() if name != SIGNED}


def verify_data(data: object, keys: Mapping[str, str] | None = None) -> dict[str, object]:
    """The verified payload of a parsed manifest, `keyId` included. Raises `ManifestError` for an unsigned manifest, an unpinned key, a signature that does not verify, or unsigned fields that differ from the payload's."""
    keys = PINNED_KEYS if keys is None else keys
    if not isinstance(data, dict):
        raise ManifestError("the manifest is not a JSON object")
    envelope = data.get(SIGNED)
    if envelope is None:
        raise ManifestError("the manifest is unsigned: it has no %r member" % SIGNED)
    if not isinstance(envelope, dict) or sorted(envelope) != sorted(ENVELOPE_FIELDS):
        raise ManifestError(
            "the %r member must hold exactly %s" % (SIGNED, ", ".join(ENVELOPE_FIELDS))
        )
    if envelope["algorithm"] != mldsa65.ALGORITHM:
        raise ManifestError(
            "the manifest is signed with %r, not %s" % (envelope["algorithm"], mldsa65.ALGORITHM)
        )
    key_id = envelope[KEY_ID]
    if not isinstance(key_id, str) or key_id not in keys:
        raise ManifestError(
            "the manifest names key %r, which is not pinned (pinned: %s)"
            % (key_id, ", ".join(sorted(keys)) or "none")
        )
    message = _unb64(envelope["payload"], "the signed payload")
    signature = _unb64(envelope["signature"], "the signature")
    if not mldsa65.verify(base64.b64decode(keys[key_id]), message, signature, CONTEXT):
        raise ManifestError("the signature does not verify against pinned key %s" % key_id)
    try:
        payload = json.loads(message.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise ManifestError("the signed payload is not JSON") from exc
    if not isinstance(payload, dict) or payload.get(KEY_ID) != key_id:
        raise ManifestError(
            "the signed payload does not name key %s in its %r member" % (key_id, KEY_ID)
        )
    fields = _unsigned_fields(data)
    signed_fields = {name: value for name, value in payload.items() if name != KEY_ID}
    differing = sorted(
        name
        for name in set(fields) | set(signed_fields)
        if fields.get(name, _MISSING) != signed_fields.get(name, _MISSING)
    )
    if differing:
        raise ManifestError(
            "the unsigned fields differ from the signed payload: %s" % ", ".join(differing)
        )
    return payload


def verify_text(text: str, keys: Mapping[str, str] | None = None) -> dict[str, object]:
    """`verify_data` of a manifest's text; text that is not JSON is refused too."""
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise ManifestError("the manifest is not JSON") from exc
    return verify_data(data, keys)


def sign_data(
    data: object,
    seed: bytes,
    keys: Mapping[str, str] | None = None,
    rnd: bytes | None = None,
) -> dict[str, object]:
    """`data` with a fresh `signed` member over its other fields, made with `seed`. The seed's key must be pinned in `keys`, and the result is verified before it is returned."""
    keys = PINNED_KEYS if keys is None else keys
    if not isinstance(data, dict):
        raise ManifestError("the manifest is not a JSON object")
    fields = _unsigned_fields(data)
    if KEY_ID in fields:
        raise ManifestError(
            "the manifest has a top-level %r member, which the signed payload reserves" % KEY_ID
        )
    try:
        public = mldsa65.public_key(seed)
    except ValueError as exc:
        raise ManifestError("the seed is not an ML-DSA-65 seed") from exc
    key_id = mldsa65.key_id(public)
    if key_id not in keys or base64.b64decode(keys[key_id]) != public:
        raise ManifestError(
            "the seed's key %s is not a pinned release-manifest key (pinned: %s)"
            % (key_id, ", ".join(sorted(keys)) or "none")
        )
    message = payload_bytes(fields, key_id)
    signed: dict[str, object] = {
        **fields,
        SIGNED: {
            "algorithm": mldsa65.ALGORITHM,
            KEY_ID: key_id,
            "payload": _b64(message),
            "signature": _b64(mldsa65.sign(seed, message, CONTEXT, rnd)),
        },
    }
    verify_data(signed, keys)
    return signed


def read_seed_file(path: str) -> bytes:
    """The 32-byte seed a file holds as base64. A file group or others may read is refused before it is opened."""
    try:
        mode = os.stat(path).st_mode
    except OSError as exc:
        raise ManifestError("cannot read the seed file %s (%s)" % (path, exc.strerror)) from exc
    if mode & SEED_FILE_MODE_MASK:
        raise ManifestError(
            "the seed file %s may be read by others (mode %03o); it must be 0600"
            % (path, mode & 0o777)
        )
    try:
        with open(path, encoding="ascii") as handle:
            text = handle.read().strip()
        seed = base64.b64decode(text, validate=True)
    except (OSError, UnicodeDecodeError, binascii.Error, ValueError) as exc:
        raise ManifestError("the seed file %s does not hold base64" % path) from exc
    if len(seed) != mldsa65.SEED_BYTES:
        raise ManifestError(
            "the seed file %s does not hold a %d-byte seed" % (path, mldsa65.SEED_BYTES)
        )
    return seed


def seed_from_store() -> bytes:
    """The seed from OpenBao, through `bao_env get --as admin --to-file` into a 0700 directory removed before returning."""
    with tempfile.TemporaryDirectory(prefix="release-manifest-") as work:
        path = os.path.join(work, "seed")
        rc = bao_env.main(["get", STORE_NAME, "--as", "admin", "--to-file", path])
        if rc != 0 or not os.path.isfile(path):
            raise ManifestError("OpenBao gave no %s (bao_env get rc=%d)" % (STORE_NAME, rc))
        return read_seed_file(path)


def render(data: Mapping[str, object]) -> str:
    """The manifest file's text: two-space indent, `/` unescaped, one trailing newline, as `jq .` writes it."""
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def _write(path: str, text: str) -> None:
    """Replace `path` with `text` in one rename, so a failed write leaves the unsigned file as it was."""
    directory = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(prefix=".manifest-", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=SELF, description="Sign or verify the CLI release manifest."
    )
    verbs = parser.add_subparsers(dest="verb", required=True)
    sign = verbs.add_parser("sign", help="sign the manifest in place")
    sign.add_argument("--manifest", required=True)
    source = sign.add_mutually_exclusive_group(required=True)
    source.add_argument("--seed-file", help="a 0600 file holding the base64 seed")
    source.add_argument(
        "--from-store", action="store_true", help="read %s from OpenBao" % STORE_NAME
    )
    verify = verbs.add_parser("verify", help="verify the manifest against the pinned key")
    verify.add_argument("--manifest", required=True)
    return parser


def main(argv: list[str]) -> int:
    args = _parser().parse_args(argv)
    try:
        with open(args.manifest, encoding="utf-8") as handle:
            text = handle.read()
        if args.verb == "verify":
            payload = verify_text(text)
            print(
                "%s: %s verifies: v%s, key %s"
                % (SELF, args.manifest, payload.get("version"), payload[KEY_ID])
            )
            return 0
        try:
            data = json.loads(text)
        except ValueError as exc:
            raise ManifestError("the manifest is not JSON") from exc
        seed = seed_from_store() if args.from_store else read_seed_file(args.seed_file)
        signed = sign_data(data, seed)
        _write(args.manifest, render(signed))
    except ManifestError as exc:
        print("%s: %s: %s" % (SELF, args.manifest, exc), file=sys.stderr)
        return 1
    except OSError as exc:
        print("%s: %s: %s" % (SELF, args.manifest, exc.strerror), file=sys.stderr)
        return 1
    envelope = signed[SIGNED]
    key_id = envelope.get(KEY_ID) if isinstance(envelope, dict) else None
    print("%s: signed %s (v%s) with key %s" % (SELF, args.manifest, signed.get("version"), key_id))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

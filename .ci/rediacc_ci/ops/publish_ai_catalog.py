"""Refresh and publish the signed on-prem AI model catalog on the public-data bucket (PLAN-sma-onprem-ai OP4, Design C, D-19).

    # 1. build: read the pinned model leaves, Hugging Face and the GGUF headers; write the unsigned files
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --channel stable --out <dir> [--seq N]
    # 2. the operator signs <dir>/manifests/<seq>.json and <dir>/channels/<channel>.json offline (OP9), which writes the `.sig` files
    # 3. upload: verify the signatures, then objects, manifest, pointer
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile public-data -- \\
        env PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --channel stable --signed-dir <dir>
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --channel stable --verify-remote
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --channel stable --out <dir> --dry-run

LAYOUT. The `models/` layout of `publish_models`, under `ai/`: `objects/<sha256>` (the weights and the LICENSE files, immutable), `manifests/<seq>.json` with its `.sig`, and `channels/<channel>.json` with its `.sig` (60 s cache, uploaded last, `seq` never lower). The pointer is `{channel, seq, manifest_sha256, published_at}`, the shape `packages/cli/src/services/server/ai/catalog.ts` parses; `modelsign sign` signs both files (`modelsign pointer` writes the detector's pointer shape, which the CLI would refuse).

WEIGHTS. The weight list is not a second source of truth: it is the `model:*` leaves of `.ci/config/pins.json`, each resolved through its `models.env` sites to a Hugging Face revision and a sha256. A weight whose Hugging Face sha256 or downloaded bytes differ from the pin is refused. Only the GGUF header is read for the KV block, by range requests (`gguf_meta`); the weight itself is downloaded once, to re-host it, and hashed while it streams.

SIGNING. The private half is held offline by the operator and no job here holds it: the upload step verifies each signature against the pinned AI public key (`catalog-keys.ts`, or `--public-key`) and refuses an unsigned or wrongly signed file, an object whose bytes differ from its manifest entry, a lower `seq`, and a pointer for another channel.

`--dry-run` prints what each mode would do and touches neither the network nor the bucket.
"""

from __future__ import annotations

import argparse
import base64
import datetime
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.parse
from typing import TYPE_CHECKING, Any, NamedTuple, Protocol

from rediacc_ci import log, paths
from rediacc_ci.core import awscli, https
from rediacc_ci.ops import gguf_meta, publish_models
from rediacc_ci.well_known import PUBLIC_DATA_BUCKET, PUBLIC_DATA_ORIGIN

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

SELF = "publish_ai_catalog"
CHANNELS = publish_models.CHANNELS
PREFIX = "ai"
SCHEMA = 1
ALG = "ed25519"
IMMUTABLE = publish_models.IMMUTABLE
POINTER_CACHE = publish_models.POINTER_CACHE
HF = "https://huggingface.co"
SECRET_NAMES = ("R2_PUBLIC_DATA_ACCESS_KEY_ID", "R2_PUBLIC_DATA_SECRET_ACCESS_KEY")
LICENSE_NAMES = ("LICENSE", "LICENSE.md", "LICENSE.txt")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
STREAM_BLOCK = 8 << 20
# What the CLI parses an embedding model by (install-ai-catalog.ts): these are never chat candidates.
EMBEDDING_ARCHES = ("bert", "nomic-bert", "xlm-roberta")
LLAMA_CPP_PIN = "image:llama-cpp-server"


class PublishError(Exception):
    """A refusal or a failed step; `main` prints it and exits 1."""


class Curated(NamedTuple):
    """What no header or API carries: the tier's place in the order and the measured numbers (discovery 12 section 2.1 and the program's local measurements)."""

    family: str
    rank: int
    quant: str
    qat: bool
    overhead_mib: int
    first_step_pct: float
    # 0 until the simulator baseline has scored the model (the program's wave 0).
    sim_success_pct: float


CURATED: dict[str, Curated] = {
    # Gemma 4 12B QAT Q4_0 on the RTX 3060: the calibration of discovery 12 section 2.1 (O planned at 512 MiB) and the first-step benchmark of 03-external-research section 9.
    "model:gemma-4-12b-qat": Curated("gemma-4", 20, "Q4_0", True, 512, 74.1, 0.0),
    # The embedding server's own row: never sized as a chat model, so its rank is the floor.
    "model:bge-m3-q8": Curated("bge-m3", 0, "Q8_0", False, 0, 0.0, 0.0),
}


class Pin(NamedTuple):
    """One `model:*` leaf of the pin registry, resolved to its file at a revision."""

    id: str
    repo: str
    file: str
    revision: str
    sha256: str


class Hub(Protocol):
    """The Hugging Face reads the refresh needs; tests substitute a fake."""

    def tree(self, repo: str, revision: str) -> list[dict[str, Any]]: ...

    def info(self, repo: str, revision: str) -> dict[str, Any]: ...

    def read_range(self, repo: str, revision: str, path: str, start: int, end: int) -> bytes: ...

    def download(self, repo: str, revision: str, path: str, dest: pathlib.Path) -> tuple[str, int]:
        """Stream the file to `dest`; return its sha256 and size."""
        ...


class Runner(Protocol):
    def __call__(
        self, argv: list[str], env: Mapping[str, str], cwd: pathlib.Path | None, /
    ) -> int: ...


# ---- Ed25519 verification (RFC 8032), so the upload step needs no package and no signing tool ----

_P = 2**255 - 19
_L = 2**252 + 27742317777372353535851937790883648493
_D = -121665 * pow(121666, -1, _P) % _P
_I = pow(2, (_P - 1) // 4, _P)
_BASE_Y = 4 * pow(5, -1, _P) % _P
SPKI_PREFIX = bytes.fromhex("302a300506032b6570032100")


def _recover_x(y: int, sign: int) -> int | None:
    if y >= _P:
        return None
    x2 = (y * y - 1) * pow(_D * y * y + 1, -1, _P) % _P
    x = pow(x2, (_P + 3) // 8, _P)
    if (x * x - x2) % _P != 0:
        x = x * _I % _P
    if (x * x - x2) % _P != 0:
        return None
    if x == 0 and sign:
        return None
    return _P - x if x & 1 != sign else x


_BASE_X = _recover_x(_BASE_Y, 0) or 0
_BASE = (_BASE_X, _BASE_Y, 1, _BASE_X * _BASE_Y % _P)


def _add(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    aa, bb = (a[1] - a[0]) * (b[1] - b[0]) % _P, (a[1] + a[0]) * (b[1] + b[0]) % _P
    cc, dd = 2 * a[3] * b[3] * _D % _P, 2 * a[2] * b[2] % _P
    e, f, g, h = bb - aa, dd - cc, dd + cc, bb + aa
    return (e * f % _P, g * h % _P, f * g % _P, e * h % _P)


def point_mul(scalar: int, point: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    result = (0, 1, 1, 0)
    while scalar:
        if scalar & 1:
            result = _add(result, point)
        point = _add(point, point)
        scalar >>= 1
    return result


def _equal(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return (a[0] * b[2] - b[0] * a[2]) % _P == 0 and (a[1] * b[2] - b[1] * a[2]) % _P == 0


def _decompress(data: bytes) -> tuple[int, int, int, int] | None:
    if len(data) != 32:
        return None
    y = int.from_bytes(data, "little")
    x = _recover_x(y & (2**255 - 1), y >> 255)
    if x is None:
        return None
    y &= 2**255 - 1
    return (x, y, 1, x * y % _P)


def ed25519_verify(public: bytes, message: bytes, signature: bytes) -> bool:
    """True when `signature` (64 bytes) is a valid Ed25519 signature of `message` under the raw 32-byte `public` key."""
    if len(public) != 32 or len(signature) != 64:
        return False
    a, r = _decompress(public), _decompress(signature[:32])
    s = int.from_bytes(signature[32:], "little")
    if a is None or r is None or s >= _L:
        return False
    h = int.from_bytes(hashlib.sha512(signature[:32] + public + message).digest(), "little") % _L
    return _equal(point_mul(s, _BASE), _add(r, point_mul(h, a)))


def pinned_keys(path: pathlib.Path | None = None) -> list[bytes]:
    """The raw public keys `catalog-keys.ts` pins, the CLI's own list (empty until OP9 supplies one)."""
    source = (
        path
        or paths.repo_root()
        / "packages"
        / "cli"
        / "src"
        / "services"
        / "server"
        / "ai"
        / "catalog-keys.ts"
    )
    text = re.sub(r"/\*.*?\*/|//[^\n]*", "", source.read_text(), flags=re.DOTALL)
    return [decode_public_key(m) for m in re.findall(r"key:\s*'([^']+)'", text)]


def decode_public_key(text: str) -> bytes:
    """Raw 32 bytes from base64 of the raw key or its SPKI DER wrapping."""
    raw = base64.b64decode(text.strip())
    if len(raw) == 44 and raw.startswith(SPKI_PREFIX):
        raw = raw[len(SPKI_PREFIX) :]
    if len(raw) != 32:
        raise PublishError("a public key is 32 bytes raw or its SPKI DER wrapping")
    return raw


def check_signature(keys: Sequence[bytes], what: str, data: bytes, sig_text: bytes | None) -> None:
    """Refuse a missing signature, an empty key set, and a signature no pinned key made."""
    if sig_text is None:
        raise PublishError("the %s is unsigned: no .sig file beside it" % what)
    if not keys:
        raise PublishError(
            "no AI catalog public key is pinned: pass --public-key or fill catalog-keys.ts (OP9)"
        )
    try:
        raw = base64.b64decode(sig_text.decode().strip(), validate=True)
    except ValueError as exc:
        raise PublishError("the %s signature is not base64" % what) from exc
    if not any(ed25519_verify(key, data, raw) for key in keys):
        raise PublishError("the %s is not signed by the catalog key" % what)


# ---- the pin registry ----


def model_pins(root: pathlib.Path | None = None) -> list[Pin]:
    """Every `model:*` leaf of `.ci/config/pins.json`, resolved through its env sites to a revision and a sha256."""
    root = root or paths.repo_root()
    registry = json.loads((root / ".ci" / "config" / "pins.json").read_text())
    leaves = (
        registry.get("entries", registry.get("pins")) if isinstance(registry, dict) else registry
    )
    if not isinstance(leaves, list):
        raise PublishError(".ci/config/pins.json holds no list of pins")
    out: list[Pin] = []
    for leaf in leaves:
        if not str(leaf.get("id", "")).startswith("model:"):
            continue
        values: dict[str, str] = {}
        for site in leaf["sites"]:
            env_file = root / site["repo"] / site["file"]
            env = dict(
                line.split("=", 1)
                for line in env_file.read_text().splitlines()
                if "=" in line and not line.startswith("#")
            )
            values[site["role"]] = env[site["env"]].strip()
        source = leaf["source"]
        out.append(
            Pin(
                leaf["id"], source["repo"], source["file"], values["version"], values["sha256:file"]
            )
        )
    if not out:
        raise PublishError("the pin registry holds no model:* leaf")
    return sorted(out)


def engine_build(root: pathlib.Path | None = None) -> str:
    """The pinned llama.cpp build as `b<N>` (the catalog's `llama_cpp_min_build`)."""
    root = root or paths.repo_root()
    compose = (root / "private" / "ai-lab" / "engine" / "compose.yml").read_text()
    found = re.search(r"llama\.cpp:server-cuda-b(\d+)@sha256:", compose)
    if not found:
        raise PublishError("private/ai-lab/engine/compose.yml carries no pinned llama.cpp build")
    return "b" + found.group(1)


# ---- Hugging Face ----


class HuggingFace:
    """The real `Hub`: the tree and expand APIs, range reads of the header, one streamed download."""

    def __init__(self, token: str = "") -> None:
        self._headers = {"Authorization": "Bearer " + token} if token else {}

    def _json(self, url: str) -> Any:
        try:
            with https.urlopen(
                https.build_request(url, headers=self._headers), timeout=60
            ) as reply:
                return json.loads(reply.read())
        except (urllib.error.URLError, OSError, ValueError) as exc:
            raise PublishError("GET %s failed: %s" % (url, exc)) from exc

    def tree(self, repo: str, revision: str) -> list[dict[str, Any]]:
        return self._json("%s/api/models/%s/tree/%s?recursive=true" % (HF, repo, revision))

    def info(self, repo: str, revision: str) -> dict[str, Any]:
        query = "expand[]=gguf&expand[]=cardData&expand[]=sha&expand[]=lastModified"
        return self._json("%s/api/models/%s/revision/%s?%s" % (HF, repo, revision, query))

    def _resolve(self, repo: str, revision: str, path: str) -> str:
        return "%s/%s/resolve/%s/%s" % (HF, repo, revision, urllib.parse.quote(path))

    def read_range(self, repo: str, revision: str, path: str, start: int, end: int) -> bytes:
        headers = {**self._headers, "Range": "bytes=%d-%d" % (start, end)}
        try:
            with https.urlopen(
                https.build_request(self._resolve(repo, revision, path), headers=headers),
                timeout=120,
            ) as reply:
                return reply.read()
        except (urllib.error.URLError, OSError) as exc:
            raise PublishError("range read of %s/%s failed: %s" % (repo, path, exc)) from exc

    def download(self, repo: str, revision: str, path: str, dest: pathlib.Path) -> tuple[str, int]:
        digest, size = hashlib.sha256(), 0
        try:
            with (
                https.urlopen(
                    https.build_request(self._resolve(repo, revision, path), headers=self._headers),
                    timeout=600,
                ) as reply,
                dest.open("wb") as out,
            ):
                while block := reply.read(STREAM_BLOCK):
                    digest.update(block)
                    size += len(block)
                    out.write(block)
        except (urllib.error.URLError, OSError) as exc:
            raise PublishError("download of %s/%s failed: %s" % (repo, path, exc)) from exc
        return digest.hexdigest(), size


# ---- the catalog ----


def sha256_file(path: pathlib.Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while block := handle.read(STREAM_BLOCK):
            digest.update(block)
    return digest.hexdigest()


def tree_entry(tree: Sequence[Mapping[str, Any]], path: str) -> Mapping[str, Any]:
    for item in tree:
        if item.get("path") == path:
            return item
    raise PublishError("%s is not in the Hugging Face tree" % path)


def tree_sha256(item: Mapping[str, Any]) -> str:
    """The LFS oid of a tree entry, which is the file's sha256."""
    return str((item.get("lfs") or {}).get("oid", ""))


def build_entry(
    pin: Pin, hub: Hub, build: str, work: pathlib.Path
) -> tuple[dict[str, Any], dict[str, pathlib.Path]]:
    """One catalog entry for `pin`, plus the local files (weight and LICENSE, keyed by sha256) that go to `ai/objects/`."""
    row = CURATED.get(pin.id)
    if row is None:
        raise PublishError(
            "%s has no curated row (family, rank, overhead): add it to CURATED" % pin.id
        )
    tree = hub.tree(pin.repo, pin.revision)
    weight = tree_entry(tree, pin.file)
    if tree_sha256(weight) != pin.sha256:
        raise PublishError(
            "%s: Hugging Face lists sha256 %s for %s at %s, the pin says %s"
            % (pin.id, tree_sha256(weight) or "(none)", pin.file, pin.revision[:12], pin.sha256)
        )
    info = hub.info(pin.repo, pin.revision)
    reader = gguf_meta.RangeReader(
        lambda a, b: hub.read_range(pin.repo, pin.revision, pin.file, a, b)
    )
    meta = gguf_meta.read_header(reader)
    arch = str(meta.get("general.architecture", ""))
    objects: dict[str, pathlib.Path] = {}
    weight_path = work / ("weight-" + pin.sha256)
    got, size = hub.download(pin.repo, pin.revision, pin.file, weight_path)
    if got != pin.sha256:
        raise PublishError(
            "%s: the downloaded %s hashes to %s, the pin says %s"
            % (pin.id, pin.file, got, pin.sha256)
        )
    if size != int(weight.get("size", size)):
        raise PublishError(
            "%s: the download is %d bytes, Hugging Face lists %s"
            % (pin.id, size, weight.get("size"))
        )
    objects[pin.sha256] = weight_path
    licence = next(
        (tree_entry(tree, n) for n in LICENSE_NAMES if any(i.get("path") == n for i in tree)), None
    )
    if licence is None:
        raise PublishError(
            "%s: %s carries no LICENSE file at %s" % (pin.id, pin.repo, pin.revision[:12])
        )
    licence_path = work / ("license-" + pin.id.split(":", 1)[1])
    licence_sha, _ = hub.download(pin.repo, pin.revision, str(licence["path"]), licence_path)
    objects[licence_sha] = licence_path
    gguf = info.get("gguf") or {}
    card = info.get("cardData") or {}
    total_b = float(gguf.get("total", 0)) / 1e9
    spdx = str(meta.get("general.license") or card.get("license") or "")
    if not spdx:
        raise PublishError(
            "%s: neither the GGUF header nor the model card names a licence" % pin.id
        )
    entry = {
        "id": pin.id.split(":", 1)[1],
        "family": row.family,
        "rank": row.rank,
        "params_total": round(total_b, 2) or 1,
        "params_active": round(total_b, 2) or 1,
        "arch": arch,
        "files": [
            {
                "quant": row.quant,
                "qat": row.qat,
                "repo": pin.repo,
                "revision": pin.revision,
                "path": pin.file,
                "bytes": size,
                "sha256": pin.sha256,
                "file_type": "gguf",
            }
        ],
        "license": {
            "spdx": spdx,
            "link": str(
                meta.get("general.license.link")
                or "%s/%s/blob/%s/%s" % (HF, pin.repo, pin.revision, licence["path"])
            ),
            "file_sha256": licence_sha,
        },
        "ctx_max": int(gguf_meta.arch_key(meta, "context_length", 0))
        or int(gguf.get("context_length", 1)),
        "kv": gguf_meta.kv_block(meta),
        "overhead_mib": row.overhead_mib,
        "tool_calling": {
            "template": bool(meta.get("tools", False)),
            "first_step_pct": row.first_step_pct,
            "sim_success_pct": row.sim_success_pct,
        },
        "llama_cpp_min_build": build,
        "published_at": str(info.get("lastModified") or now()),
    }
    return entry, objects


def now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def canonical(value: Any) -> bytes:
    return (json.dumps(value, indent=2, sort_keys=False) + "\n").encode()


def build(
    args: argparse.Namespace, hub: Hub, seq: int, root: pathlib.Path | None = None
) -> pathlib.Path:
    """Write the unsigned catalog under `--out`: `objects/`, `manifests/<seq>.json` and `channels/<channel>.json`."""
    out = pathlib.Path(args.out)
    for sub in ("objects", "manifests", "channels"):
        (out / sub).mkdir(parents=True, exist_ok=True)
    models: list[dict[str, Any]] = []
    build_tag = engine_build(root)
    with tempfile.TemporaryDirectory(prefix="publish-ai-catalog-") as tmp:
        work = pathlib.Path(tmp)
        for pin in model_pins(root):
            entry, objects = build_entry(pin, hub, build_tag, work)
            models.append(entry)
            for digest, source in objects.items():
                shutil.move(str(source), out / "objects" / digest)
    manifest = {"schema": SCHEMA, "seq": seq, "alg": ALG, "created_at": now(), "models": models}
    body = canonical(manifest)
    (out / "manifests" / ("%d.json" % seq)).write_bytes(body)
    pointer = {
        "channel": args.channel,
        "seq": seq,
        "manifest_sha256": hashlib.sha256(body).hexdigest(),
        "published_at": now(),
    }
    (out / "channels" / ("%s.json" % args.channel)).write_bytes(canonical(pointer))
    return out


# ---- verification and upload ----


def read_optional(path: pathlib.Path) -> bytes | None:
    return path.read_bytes() if path.is_file() else None


def verify_catalog(
    keys: Sequence[bytes],
    channel: str,
    pointer: bytes,
    pointer_sig: bytes | None,
    manifest: bytes,
    manifest_sig: bytes | None,
) -> dict[str, Any]:
    """The CLI's checks on a pointer and its manifest, in its order: the pointer's signature, channel and digest, then the manifest's."""
    check_signature(keys, "pointer", pointer, pointer_sig)
    try:
        point = json.loads(pointer)
        digest = hashlib.sha256(manifest).hexdigest()
        if point["channel"] != channel:
            raise PublishError(
                "the pointer is signed for %s, this is the %s channel" % (point["channel"], channel)
            )
        if point["manifest_sha256"] != digest:
            raise PublishError(
                "the manifest is %s, the pointer names %s" % (digest, point["manifest_sha256"])
            )
        check_signature(keys, "manifest", manifest, manifest_sig)
        body = json.loads(manifest)
        if body["seq"] != point["seq"]:
            raise PublishError(
                "the manifest is seq %s, the pointer names %s" % (body["seq"], point["seq"])
            )
        return {"pointer": point, "manifest": body}
    except (ValueError, KeyError, TypeError) as exc:
        raise PublishError("the pointer or manifest is not a catalog file: %s" % exc) from exc


def listed_objects(manifest: Mapping[str, Any]) -> dict[str, int]:
    """sha256 to size for every weight and LICENSE the manifest names."""
    found: dict[str, int] = {}
    for model in manifest["models"]:
        for file in model["files"]:
            found[file["sha256"]] = int(file["bytes"])
        found.setdefault(model["license"]["file_sha256"], 0)
    return found


def verify_signed_dir(
    directory: pathlib.Path, channel: str, keys: Sequence[bytes]
) -> dict[str, Any]:
    """Everything the upload step refuses before a byte leaves: signatures, the digest chain, every object's bytes."""
    pointer_path = directory / "channels" / ("%s.json" % channel)
    pointer = read_optional(pointer_path)
    if pointer is None:
        raise PublishError("%s is missing" % pointer_path)
    seq = json.loads(pointer)["seq"]
    manifest_path = directory / "manifests" / ("%s.json" % seq)
    manifest = read_optional(manifest_path)
    if manifest is None:
        raise PublishError("%s is missing" % manifest_path)
    verified = verify_catalog(
        keys,
        channel,
        pointer,
        read_optional(pointer_path.with_name(pointer_path.name + ".sig")),
        manifest,
        read_optional(manifest_path.with_name(manifest_path.name + ".sig")),
    )
    for digest, size in listed_objects(verified["manifest"]).items():
        path = directory / "objects" / digest
        if not path.is_file():
            raise PublishError(
                "object %s is listed by the manifest and missing from the directory" % digest
            )
        if sha256_file(path) != digest:
            raise PublishError("object %s: the bytes hash to something else" % digest)
        if size and path.stat().st_size != size:
            raise PublishError(
                "object %s is %d bytes, the manifest lists %d" % (digest, path.stat().st_size, size)
            )
    return verified


def upload_argv(local: pathlib.Path, key: str, cache: str, endpoint: str) -> list[str]:
    opaque = key.endswith(".sig") or key.startswith("objects/")
    return [
        awscli.AWS,
        "s3",
        "cp",
        str(local),
        "s3://%s/%s/%s" % (PUBLIC_DATA_BUCKET, PREFIX, key),
        "--endpoint-url",
        endpoint,
        "--cache-control",
        cache,
        "--content-type",
        "application/octet-stream" if opaque else "application/json",
        "--no-progress",
    ]


def upload_plan(
    directory: pathlib.Path, channel: str, seq: int, endpoint: str
) -> list[tuple[str, list[str]]]:
    """Objects, then the manifest and its signature, then the pointer's signature and the pointer last."""
    objects = sorted((directory / "objects").iterdir())
    manifest = directory / "manifests" / ("%d.json" % seq)
    pointer = directory / "channels" / ("%s.json" % channel)
    groups = (
        ("object", objects, "objects/", IMMUTABLE),
        (
            "manifest",
            [manifest, manifest.with_name(manifest.name + ".sig")],
            "manifests/",
            IMMUTABLE,
        ),
        (
            "pointer",
            [pointer.with_name(pointer.name + ".sig"), pointer],
            "channels/",
            POINTER_CACHE,
        ),
    )
    return [
        (label, upload_argv(path, prefix + path.name, cache, endpoint))
        for label, files, prefix, cache in groups
        for path in files
    ]


def current_seq(channel: str, read: publish_models.Fetcher) -> tuple[int, str]:
    """The bucket's pointer `seq` and manifest digest for the channel, `(0, "")` when none exists."""
    body = read("%s/channels/%s.json" % (PREFIX, channel))
    if body is None:
        return 0, ""
    try:
        point = json.loads(body)
        return int(point["seq"]), str(point["manifest_sha256"])
    except (ValueError, KeyError, TypeError) as exc:
        raise PublishError(
            "the %s pointer in the bucket is not a pointer: %s" % (channel, exc)
        ) from exc


def publish(
    args: argparse.Namespace,
    source: Mapping[str, str],
    keys: Sequence[bytes],
    *,
    runner: Runner,
    read_bucket: publish_models.Fetcher | None = None,
) -> int:
    directory = pathlib.Path(args.signed_dir)
    endpoint = args.endpoint or publish_models.default_endpoint()
    verified = verify_signed_dir(directory, args.channel, keys)
    seq = int(verified["pointer"]["seq"])
    plan = upload_plan(directory, args.channel, seq, endpoint)
    if args.dry_run:
        for label, argv in plan:
            log.info("DRY-RUN upload %s: %s" % (label, " ".join(argv[3:5])))
        return 0
    missing = [name for name in SECRET_NAMES if not source.get(name)]
    if missing:
        raise PublishError(
            "missing %s: run under `bws_env exec --profile public-data`" % ", ".join(missing)
        )
    env = publish_models.child_env(source)
    read = read_bucket or publish_models.bucket_reader(env, endpoint)
    have_seq, have_digest = current_seq(args.channel, read)
    if seq < have_seq or (
        seq == have_seq and have_digest != verified["pointer"]["manifest_sha256"]
    ):
        raise PublishError(
            "the %s pointer is at seq %d; seq %d would not move it forward"
            % (args.channel, have_seq, seq)
        )
    for label, argv in plan:
        log.info("upload %s: %s" % (label, argv[4]))
        code = runner(awscli.argv(argv), env, None)
        if code != 0:
            raise PublishError("upload of %s exited %d" % (argv[4], code))
    return 0


def verify_remote(
    args: argparse.Namespace, keys: Sequence[bytes], get: publish_models.Fetcher
) -> int:
    """Read the published channel back through the origin and verify it as the CLI does."""
    base = "%s/%s" % (PUBLIC_DATA_ORIGIN, PREFIX)
    pointer = get("%s/channels/%s.json" % (base, args.channel))
    if pointer is None:
        raise PublishError("there is no %s pointer at the origin" % args.channel)
    seq = json.loads(pointer)["seq"]
    manifest = get("%s/manifests/%s.json" % (base, seq))
    if manifest is None:
        raise PublishError("the manifest %s.json the pointer names is missing at the origin" % seq)
    verified = verify_catalog(
        keys,
        args.channel,
        pointer,
        get("%s/channels/%s.json.sig" % (base, args.channel)),
        manifest,
        get("%s/manifests/%s.json.sig" % (base, seq)),
    )
    log.info(
        "%s: %s channel verified at seq %s with %d models"
        % (SELF, args.channel, seq, len(verified["manifest"]["models"]))
    )
    return 0


def dry_run_build(args: argparse.Namespace, root: pathlib.Path | None = None) -> int:
    for pin in model_pins(root):
        log.info(
            "DRY-RUN build %s: tree + expand of %s@%s, header range reads of %s, re-host %s as ai/objects/%s"
            % (pin.id, pin.repo, pin.revision[:12], pin.file, pin.file, pin.sha256[:12])
        )
    log.info(
        "DRY-RUN build: write %s/manifests/<seq>.json and %s/channels/%s.json unsigned"
        % (args.out, args.out, args.channel)
    )
    return 0


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog=SELF, description="Refresh and publish the signed on-prem AI model catalog."
    )
    parser.add_argument("--channel", choices=CHANNELS, required=True)
    parser.add_argument("--out", default="", help="build: write the unsigned catalog here")
    parser.add_argument(
        "--seq",
        type=int,
        default=0,
        help="build: the manifest sequence (default: the bucket's plus 1)",
    )
    parser.add_argument(
        "--signed-dir", default="", help="upload: a built directory whose files the operator signed"
    )
    parser.add_argument(
        "--verify-remote", action="store_true", help="read the published channel back and verify it"
    )
    parser.add_argument(
        "--public-key", default="", help="base64 AI catalog public key (default: catalog-keys.ts)"
    )
    parser.add_argument("--endpoint", default="")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(list(argv))
    modes = [bool(args.out), bool(args.signed_dir), args.verify_remote]
    if sum(modes) != 1:
        parser.error("name exactly one of --out (build), --signed-dir (upload) and --verify-remote")
    return args


def run(
    args: argparse.Namespace,
    source: Mapping[str, str],
    *,
    runner: Runner | None = None,
    hub: Hub | None = None,
    get: publish_models.Fetcher = publish_models.fetch,
    read_bucket: publish_models.Fetcher | None = None,
    root: pathlib.Path | None = None,
) -> int:
    keys = [decode_public_key(args.public_key)] if args.public_key else pinned_keys()
    if args.verify_remote:
        return verify_remote(args, keys, get)
    if args.signed_dir:
        return publish(
            args, source, keys, runner=runner or publish_models._run, read_bucket=read_bucket
        )
    if args.dry_run:
        return dry_run_build(args, root)
    seq = args.seq
    if not seq:
        env = publish_models.child_env(source)
        if not all(source.get(n) for n in SECRET_NAMES) and read_bucket is None:
            raise PublishError(
                "--seq is needed without bucket credentials (the next sequence is the bucket's plus 1)"
            )
        seq = (
            current_seq(
                args.channel,
                read_bucket
                or publish_models.bucket_reader(
                    env, args.endpoint or publish_models.default_endpoint()
                ),
            )[0]
            + 1
        )
    build(args, hub or HuggingFace(source.get("HF_TOKEN", "")), seq, root)
    log.info(
        "%s: wrote %s; sign manifests/%d.json and channels/%s.json offline, then upload with --signed-dir"
        % (SELF, args.out, seq, args.channel)
    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    try:
        return run(args, os.environ)
    except (PublishError, gguf_meta.GgufError) as exc:
        log.error("%s: %s" % (SELF, exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())

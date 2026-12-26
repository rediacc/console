"""`rediacc_ci.ops.publish_ai_catalog` and `gguf_meta` (PLAN-sma-onprem-ai OP4): the header reader on a recorded header, the catalog build against the pins, and the upload order, headers and refusals against a fake bucket. No network, no bucket, no real key: the hub, the runner and the bucket are fakes and the signing key is a test key."""

from __future__ import annotations

import base64
import hashlib
import json
import struct
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import gguf_meta
from rediacc_ci.ops import publish_ai_catalog as pac
from rediacc_ci.well_known import LLAMA_CPP_IMAGE_REPO

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Mapping

SECRETS = {"R2_PUBLIC_DATA_ACCESS_KEY_ID": "id", "R2_PUBLIC_DATA_SECRET_ACCESS_KEY": "secret"}
SEED = bytes(range(32))
OTHER_SEED = bytes(range(1, 33))


# ---- a recorded GGUF header, built byte for byte ----


def s(text: str) -> bytes:
    raw = text.encode()
    return struct.pack("<Q", len(raw)) + raw


def kv_u32(key: str, value: int) -> bytes:
    return s(key) + struct.pack("<II", 4, value)


def kv_str(key: str, value: str) -> bytes:
    return s(key) + struct.pack("<I", 8) + s(value)


def kv_u32_array(key: str, values: list[int]) -> bytes:
    return (
        s(key) + struct.pack("<IIQ", 9, 4, len(values)) + struct.pack("<%dI" % len(values), *values)
    )


def kv_bool_array(key: str, values: list[bool]) -> bytes:
    return s(key) + struct.pack("<IIQ", 9, 7, len(values)) + bytes(int(v) for v in values)


def kv_str_array(key: str, values: list[str]) -> bytes:
    return s(key) + struct.pack("<IIQ", 9, 8, len(values)) + b"".join(s(v) for v in values)


def gguf(arch: str, extra: list[bytes], tools: bool = True) -> bytes:
    entries = [
        kv_str("general.architecture", arch),
        kv_str("general.license", "apache-2.0"),
        kv_str_array("tokenizer.ggml.tokens", ["tok%d" % i for i in range(3000)]),
        kv_str(
            "tokenizer.chat_template", "{% if tools %}tool calls{% endif %}" if tools else "plain"
        ),
        *extra,
    ]
    return b"GGUF" + struct.pack("<IQQ", 3, 0, len(entries)) + b"".join(entries) + b"\x00" * 64


CHAT = gguf(
    "gemma4",
    [
        kv_u32("gemma4.block_count", 4),
        kv_u32("gemma4.context_length", 131072),
        kv_u32("gemma4.attention.head_count", 8),
        kv_u32_array("gemma4.attention.head_count_kv", [2, 2, 2, 2]),
        kv_u32("gemma4.attention.key_length", 256),
        kv_u32("gemma4.attention.value_length", 256),
        kv_u32("gemma4.attention.key_length_swa", 128),
        kv_u32("gemma4.attention.value_length_swa", 128),
        kv_u32("gemma4.attention.sliding_window", 1024),
        kv_bool_array("gemma4.attention.sliding_window_pattern", [True, True, True, False]),
        kv_u32("gemma4.attention.shared_kv_layers", 0),
    ],
)
EMBED = gguf(
    "bert",
    [
        kv_u32("bert.block_count", 3),
        kv_u32("bert.context_length", 8192),
        kv_u32("bert.embedding_length", 1024),
        kv_u32("bert.attention.head_count", 16),
    ],
    tools=False,
)


def test_header_reader_keeps_only_the_sizing_keys_and_reads_ranges() -> None:
    calls: list[tuple[int, int]] = []

    def fetch(start: int, end: int) -> bytes:
        calls.append((start, end))
        return CHAT[start : end + 1]

    reader = gguf_meta.RangeReader(fetch, chunk=512)
    meta = gguf_meta.read_header(reader)
    assert meta["general.architecture"] == "gemma4"
    assert meta["gemma4.attention.head_count_kv"] == [2, 2, 2, 2]
    assert meta["gemma4.attention.sliding_window_pattern"] == [1, 1, 1, 0]
    assert meta["tools"] is True
    assert not any(k.startswith("tokenizer.ggml") for k in meta)
    assert len(calls) > 1, "the header is read in ranges, never as one download"
    assert reader.fetched <= len(CHAT) + 512
    assert gguf_meta.kv_block(meta) == {
        "block_count": 4,
        "shared_kv_layers": 0,
        "head_count_kv": [2, 2, 2, 2],
        "key_length": 256,
        "value_length": 256,
        "key_length_swa": 128,
        "value_length_swa": 128,
        "sliding_window": 1024,
        "swa_pattern": [1, 1, 1, 0],
    }


def test_embedding_header_expands_to_one_kv_head_count_per_layer() -> None:
    meta = gguf_meta.read_header(gguf_meta.RangeReader(lambda a, b: EMBED[a : b + 1]))
    kv = gguf_meta.kv_block(meta)
    assert kv["head_count_kv"] == [16, 16, 16]
    assert kv["key_length"] == 64
    assert kv["swa_pattern"] == [0, 0, 0]
    assert meta["tools"] is False


def test_not_a_gguf_is_refused() -> None:
    with pytest.raises(gguf_meta.GgufError):
        gguf_meta.read_header(gguf_meta.RangeReader(lambda _a, _b: b"NOPE" + b"\0" * 64))


# ---- Ed25519 and the test signer ----


def compress(point: tuple[int, int, int, int]) -> bytes:
    inv = pow(point[2], -1, pac._P)
    x, y = point[0] * inv % pac._P, point[1] * inv % pac._P
    return (y | (x & 1) << 255).to_bytes(32, "little")


def public_of(seed: bytes) -> bytes:
    a = int.from_bytes(hashlib.sha512(seed).digest()[:32], "little")
    a = (a & ((1 << 254) - 8)) | (1 << 254)
    return compress(pac.point_mul(a, pac._BASE))


def sign(seed: bytes, message: bytes) -> bytes:
    digest = hashlib.sha512(seed).digest()
    a = (int.from_bytes(digest[:32], "little") & ((1 << 254) - 8)) | (1 << 254)
    pub = compress(pac.point_mul(a, pac._BASE))
    r = int.from_bytes(hashlib.sha512(digest[32:] + message).digest(), "little") % pac._L
    rb = compress(pac.point_mul(r, pac._BASE))
    k = int.from_bytes(hashlib.sha512(rb + pub + message).digest(), "little") % pac._L
    return rb + ((r + k * a) % pac._L).to_bytes(32, "little")


def sig_text(seed: bytes, message: bytes) -> bytes:
    return base64.b64encode(sign(seed, message)) + b"\n"


def test_ed25519_matches_the_rfc_8032_vector_and_refuses_a_flipped_bit() -> None:
    seed = bytes.fromhex("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb")
    pub = bytes.fromhex("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c")
    signature = bytes.fromhex(
        "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da"
        "085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"
    )
    assert public_of(seed) == pub
    assert sign(seed, b"\x72") == signature
    assert pac.ed25519_verify(pub, b"\x72", signature)
    assert not pac.ed25519_verify(pub, b"\x73", signature)
    assert not pac.ed25519_verify(pub, b"\x72", signature[:-1] + b"\x01")


# ---- a fake pin registry and a fake Hugging Face ----

GEMMA = b"gemma-weights" * 10
BGE = b"bge-weights" * 10
LICENSE = b"the licence text"


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def make_root(tmp_path: pathlib.Path, gemma_sha: str | None = None) -> pathlib.Path:
    root = tmp_path / "root"
    (root / ".ci" / "config").mkdir(parents=True)
    (root / "private" / "ai-lab" / "engine").mkdir(parents=True)
    (root / "private" / "ai-lab" / "engine" / "models.env").write_text(
        "# pins\nGEMMA_REVISION=%s\nGEMMA_SHA256=%s\nBGE_REVISION=%s\nBGE_SHA256=%s\n"
        % ("a" * 40, gemma_sha or sha(GEMMA), "b" * 40, sha(BGE))
    )
    (root / "private" / "ai-lab" / "engine" / "compose.yml").write_text(
        "    image: %s:server-cuda-b13024@sha256:%s\n" % (LLAMA_CPP_IMAGE_REPO, "c" * 64)
    )

    def leaf(ident: str, repo: str, file: str, rev: str, digest: str) -> dict[str, Any]:
        site = {"repo": "private/ai-lab", "file": "engine/models.env"}
        return {
            "id": ident,
            "source": {"type": "hf-file", "repo": repo, "file": file},
            "sites": [
                {**site, "role": "version", "env": rev},
                {**site, "role": "sha256:file", "env": digest},
            ],
        }

    pins = {
        "entries": [
            {"id": "image:other", "sites": []},
            leaf(
                "model:gemma-4-12b-qat", "g/gemma", "gemma.gguf", "GEMMA_REVISION", "GEMMA_SHA256"
            ),
            leaf("model:bge-m3-q8", "b/bge", "bge.gguf", "BGE_REVISION", "BGE_SHA256"),
        ]
    }
    (root / ".ci" / "config" / "pins.json").write_text(json.dumps(pins))
    return root


class FakeHub:
    def __init__(self, *, tree_sha: str | None = None, served: bytes | None = None) -> None:
        self.tree_sha = tree_sha
        self.served = served
        self.downloads: list[str] = []
        self.ranges = 0

    def files(self, repo: str) -> dict[str, bytes]:
        return {
            "g/gemma": {"gemma.gguf": GEMMA, "LICENSE": LICENSE},
            "b/bge": {"bge.gguf": BGE, "LICENSE": LICENSE},
        }[repo]

    def tree(self, repo: str, _revision: str) -> list[dict[str, Any]]:
        out = []
        for path, data in self.files(repo).items():
            digest = self.tree_sha if (self.tree_sha and path.endswith(".gguf")) else sha(data)
            out.append({"path": path, "size": len(data), "lfs": {"oid": digest}})
        return out

    def info(self, _repo: str, _revision: str) -> dict[str, Any]:
        return {
            "gguf": {"total": 12_000_000_000},
            "cardData": {"license": "apache-2.0"},
            "lastModified": "2026-12-01T00:00:00Z",
        }

    def read_range(self, repo: str, _revision: str, _path: str, start: int, end: int) -> bytes:
        self.ranges += 1
        return {"g/gemma": CHAT, "b/bge": EMBED}[repo][start : end + 1]

    def download(self, repo: str, _revision: str, path: str, dest: pathlib.Path) -> tuple[str, int]:
        self.downloads.append(path)
        data = (
            self.served
            if (self.served is not None and path.endswith(".gguf"))
            else self.files(repo)[path]
        )
        dest.write_bytes(data)
        return sha(data), len(data)


def build_args(tmp_path: pathlib.Path, *extra: str):
    return pac.parse_args(
        ["--channel", "stable", "--out", str(tmp_path / "out"), "--seq", "3", *extra]
    )


def test_build_reads_pins_and_headers_and_rehosts_by_sha256(tmp_path: pathlib.Path) -> None:
    root = make_root(tmp_path)
    hub = FakeHub()
    code = pac.run(build_args(tmp_path), SECRETS, hub=hub, root=root)
    assert code == 0
    out = tmp_path / "out"
    manifest = json.loads((out / "manifests" / "3.json").read_text())
    ids = [m["id"] for m in manifest["models"]]
    assert ids == ["bge-m3-q8", "gemma-4-12b-qat"]
    gemma = next(m for m in manifest["models"] if m["id"] == "gemma-4-12b-qat")
    assert gemma["files"][0]["sha256"] == sha(GEMMA)
    assert gemma["files"][0]["bytes"] == len(GEMMA)
    assert gemma["kv"]["head_count_kv"] == [2, 2, 2, 2]
    assert gemma["ctx_max"] == 131072
    assert gemma["llama_cpp_min_build"] == "b13024"
    assert gemma["tool_calling"]["template"] is True
    assert gemma["license"]["file_sha256"] == sha(LICENSE)
    assert (out / "objects" / sha(GEMMA)).read_bytes() == GEMMA
    assert (out / "objects" / sha(LICENSE)).read_bytes() == LICENSE
    pointer = json.loads((out / "channels" / "stable.json").read_text())
    assert pointer["manifest_sha256"] == sha((out / "manifests" / "3.json").read_bytes())
    assert sorted(pointer) == ["channel", "manifest_sha256", "published_at", "seq"]
    assert hub.ranges >= 2, "the headers are read by range, not downloaded twice"


def test_build_refuses_a_weight_whose_hub_sha256_differs_from_its_pin(
    tmp_path: pathlib.Path,
) -> None:
    root = make_root(tmp_path)
    with pytest.raises(pac.PublishError, match="the pin says"):
        pac.run(build_args(tmp_path), SECRETS, hub=FakeHub(tree_sha="f" * 64), root=root)
    assert not (tmp_path / "out" / "manifests" / "3.json").exists()


def test_build_refuses_downloaded_bytes_that_differ_from_the_pin(tmp_path: pathlib.Path) -> None:
    root = make_root(tmp_path)
    with pytest.raises(pac.PublishError, match="hashes to"):
        pac.run(build_args(tmp_path), SECRETS, hub=FakeHub(served=b"tampered"), root=root)


def test_a_model_leaf_without_a_curated_row_is_refused(tmp_path: pathlib.Path) -> None:
    root = make_root(tmp_path)
    pins = json.loads((root / ".ci/config/pins.json").read_text())
    pins["entries"][1]["id"] = "model:unknown"
    (root / ".ci/config/pins.json").write_text(json.dumps(pins))
    with pytest.raises(pac.PublishError, match="curated row"):
        pac.run(build_args(tmp_path), SECRETS, hub=FakeHub(), root=root)


def test_build_dry_run_touches_nothing(tmp_path: pathlib.Path) -> None:
    root = make_root(tmp_path)
    hub = FakeHub()
    assert pac.run(build_args(tmp_path, "--dry-run"), SECRETS, hub=hub, root=root) == 0
    assert hub.downloads == []
    assert hub.ranges == 0
    assert not (tmp_path / "out").exists()


def test_the_real_pins_resolve_to_the_models_env_values() -> None:
    # Few GitHub jobs may read private/ai-lab (RESTRICTED in workflow_submodule_deps.py). Without it the pins are an error, never an empty list.
    if not (paths.repo_root() / "private" / "ai-lab" / ".git").exists():
        with pytest.raises(FileNotFoundError, match="ai-lab"):
            pac.model_pins()
        return
    pins = {p.id: p for p in pac.model_pins()}
    assert {"model:gemma-4-12b-qat", "model:bge-m3-q8"} <= set(pins)
    assert all(pac.SHA256.match(p.sha256) and len(p.revision) == 40 for p in pins.values())
    assert set(pins) <= set(pac.CURATED), "every pinned model needs its curated row"
    assert pac.engine_build().startswith("b")


# ---- the upload ----


class FakeRunner:
    def __init__(self, fail_on: str = "") -> None:
        self.calls: list[list[str]] = []
        self.fail_on = fail_on

    def __call__(self, argv: list[str], _env: Mapping[str, str], _cwd: pathlib.Path | None) -> int:
        self.calls.append(list(argv))
        return 3 if self.fail_on and self.fail_on in argv[4] else 0


def built_dir(
    tmp_path: pathlib.Path, *, seed: bytes | None = SEED, channel: str = "stable"
) -> pathlib.Path:
    root = make_root(tmp_path)
    args = pac.parse_args(["--channel", channel, "--out", str(tmp_path / "out"), "--seq", "3"])
    pac.run(args, SECRETS, hub=FakeHub(), root=root)
    out = tmp_path / "out"
    if seed is not None:
        for rel in ("manifests/3.json", f"channels/{channel}.json"):
            (out / (rel + ".sig")).write_bytes(sig_text(seed, (out / rel).read_bytes()))
    return out


def upload_args(directory: pathlib.Path, *extra: str):
    return pac.parse_args(
        [
            "--channel",
            "stable",
            "--signed-dir",
            str(directory),
            "--public-key",
            base64.b64encode(public_of(SEED)).decode(),
            *extra,
        ]
    )


def uploads(runner: FakeRunner) -> list[tuple[str, str]]:
    return [(c[4].split("/ai/", 1)[1], c[c.index("--cache-control") + 1]) for c in runner.calls]


BUCKET: dict[str, bytes] = {}


@pytest.fixture(autouse=True)
def _bucket() -> None:
    BUCKET.clear()


def test_upload_order_is_objects_manifest_then_pointer_with_the_models_headers(
    tmp_path: pathlib.Path,
) -> None:
    out = built_dir(tmp_path)
    runner = FakeRunner()
    assert pac.run(upload_args(out), SECRETS, runner=runner, read_bucket=BUCKET.get) == 0
    keys = [k for k, _ in uploads(runner)]
    assert keys[:3] == sorted(["objects/" + sha(x) for x in (GEMMA, BGE, LICENSE)])
    assert keys[3:] == [
        "manifests/3.json",
        "manifests/3.json.sig",
        "channels/stable.json.sig",
        "channels/stable.json",
    ]
    headers = dict(uploads(runner))
    assert headers["objects/" + sha(GEMMA)] == pac.IMMUTABLE
    assert headers["manifests/3.json"] == pac.IMMUTABLE
    assert headers["channels/stable.json"] == "public, max-age=60"
    assert headers["channels/stable.json.sig"] == "public, max-age=60"


def test_an_unsigned_manifest_is_refused_before_any_upload(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    (out / "manifests" / "3.json.sig").unlink()
    runner = FakeRunner()
    with pytest.raises(pac.PublishError, match="manifest is unsigned"):
        pac.run(upload_args(out), SECRETS, runner=runner, read_bucket=BUCKET.get)
    assert runner.calls == []


def test_an_unsigned_pointer_and_a_wrong_key_are_refused(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    (out / "channels" / "stable.json.sig").unlink()
    with pytest.raises(pac.PublishError, match="pointer is unsigned"):
        pac.run(upload_args(out), SECRETS, runner=FakeRunner(), read_bucket=BUCKET.get)
    (out / "channels" / "stable.json.sig").write_bytes(
        sig_text(OTHER_SEED, (out / "channels" / "stable.json").read_bytes())
    )
    with pytest.raises(pac.PublishError, match="not signed by the catalog key"):
        pac.run(upload_args(out), SECRETS, runner=FakeRunner(), read_bucket=BUCKET.get)


def test_no_pinned_key_refuses_everything(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    args = pac.parse_args(["--channel", "stable", "--signed-dir", str(out)])
    with pytest.raises(pac.PublishError, match="no AI catalog public key"):
        pac.run(args, SECRETS, runner=FakeRunner(), read_bucket=BUCKET.get)


def test_the_detector_key_cannot_sign_the_catalog(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path, seed=OTHER_SEED)
    with pytest.raises(pac.PublishError, match="not signed by the catalog key"):
        pac.run(upload_args(out), SECRETS, runner=FakeRunner(), read_bucket=BUCKET.get)


def test_a_changed_object_byte_is_refused(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    path = out / "objects" / sha(GEMMA)
    path.write_bytes(path.read_bytes()[:-1] + b"X")
    runner = FakeRunner()
    with pytest.raises(pac.PublishError, match="hash to something else"):
        pac.run(upload_args(out), SECRETS, runner=runner, read_bucket=BUCKET.get)
    assert runner.calls == []


def test_a_lower_seq_than_the_bucket_holds_is_refused(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    BUCKET["ai/channels/stable.json"] = json.dumps({"seq": 9, "manifest_sha256": "0" * 64}).encode()
    runner = FakeRunner()
    with pytest.raises(pac.PublishError, match="would not move it forward"):
        pac.run(upload_args(out), SECRETS, runner=runner, read_bucket=BUCKET.get)
    assert runner.calls == []


def test_a_pointer_for_another_channel_is_refused(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path, channel="edge")
    (out / "channels" / "stable.json").write_bytes((out / "channels" / "edge.json").read_bytes())
    (out / "channels" / "stable.json.sig").write_bytes(
        (out / "channels" / "edge.json.sig").read_bytes()
    )
    with pytest.raises(pac.PublishError, match="signed for edge"):
        pac.run(upload_args(out), SECRETS, runner=FakeRunner(), read_bucket=BUCKET.get)


def test_upload_dry_run_verifies_but_runs_nothing(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    runner = FakeRunner()
    assert pac.run(upload_args(out, "--dry-run"), {}, runner=runner, read_bucket=BUCKET.get) == 0
    assert runner.calls == []


def test_missing_bucket_credentials_are_refused(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    with pytest.raises(pac.PublishError, match="R2_PUBLIC_DATA_ACCESS_KEY_ID"):
        pac.run(upload_args(out), {}, runner=FakeRunner(), read_bucket=BUCKET.get)


def test_a_failed_upload_stops_the_run_before_the_pointer(tmp_path: pathlib.Path) -> None:
    out = built_dir(tmp_path)
    runner = FakeRunner(fail_on="manifests/3.json")
    with pytest.raises(pac.PublishError, match="exited 3"):
        pac.run(upload_args(out), SECRETS, runner=runner, read_bucket=BUCKET.get)
    assert not any("channels/" in c[4] for c in runner.calls)


# ---- verify-remote ----


def remote(out: pathlib.Path) -> dict[str, bytes]:
    base = pac.PUBLIC_DATA_ORIGIN + "/ai/"
    return {
        base + rel: (out / rel).read_bytes()
        for rel in (
            "channels/stable.json",
            "channels/stable.json.sig",
            "manifests/3.json",
            "manifests/3.json.sig",
        )
    }


def verify_args():
    return pac.parse_args(
        [
            "--channel",
            "stable",
            "--verify-remote",
            "--public-key",
            base64.b64encode(public_of(SEED)).decode(),
        ]
    )


def test_verify_remote_reads_the_published_channel_back(tmp_path: pathlib.Path) -> None:
    files = remote(built_dir(tmp_path))
    assert pac.run(verify_args(), {}, get=files.get) == 0


def test_verify_remote_refuses_a_tampered_manifest_and_a_missing_pointer(
    tmp_path: pathlib.Path,
) -> None:
    files = remote(built_dir(tmp_path))
    key = pac.PUBLIC_DATA_ORIGIN + "/ai/manifests/3.json"
    files[key] = (
        files[key].replace(b"stable", b"edge!!") if b"stable" in files[key] else files[key] + b" "
    )
    with pytest.raises(pac.PublishError, match="the manifest is"):
        pac.run(verify_args(), {}, get=files.get)
    with pytest.raises(pac.PublishError, match="no stable pointer"):
        pac.run(verify_args(), {}, get=lambda _url: None)


def test_repo_root_is_the_lease() -> None:
    assert (paths.repo_root() / ".ci" / "rediacc_ci" / "ops" / "publish_ai_catalog.py").is_file()


def test_a_pin_file_without_a_list_of_pins_is_refused(tmp_path: pathlib.Path) -> None:
    """A null or missing list must not read as a catalogue with no model."""
    root = make_root(tmp_path)
    (root / ".ci" / "config" / "pins.json").write_text('{"entries": null}')
    with pytest.raises(pac.PublishError, match="holds no list of pins"):
        pac.model_pins(root)

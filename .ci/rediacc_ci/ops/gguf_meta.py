"""Read the sizing-relevant keys of a GGUF header, from a file or from HTTP range requests, without touching a tensor.

The tensors sit after the metadata block, so a 12 GB model's header is a few MiB: most of it the tokenizer's string arrays, which have to be walked (their entries are length-prefixed) but are never kept. `RangeReader` fetches the file in `CHUNK`-sized ranges as the walk needs them and counts the bytes it fetched; `read_header` returns only the keys `kv_block` and the catalog need.

Ported from the prototype's `gguf_meta.py` and `gguf_remote_meta.py` (PLAN-sma-onprem-ai OP4); the catalog refresh (`publish_ai_catalog`) is its caller.
"""

from __future__ import annotations

import struct
from typing import IO, TYPE_CHECKING, Any, Protocol

if TYPE_CHECKING:
    from collections.abc import Callable

CHUNK = 1 << 20
MAGIC = b"GGUF"
SCALARS = {
    0: "B",
    1: "b",
    2: "H",
    3: "h",
    4: "I",
    5: "i",
    6: "f",
    7: "?",
    10: "Q",
    11: "q",
    12: "d",
}
STRING, ARRAY = 8, 9
# A numeric array longer than this is summarised, not kept: the tokenizer's score and type arrays.
KEEP_ARRAY = 256
# Keys kept besides the architecture's own: every `<arch>.<name>` below plus these.
GENERAL = (
    "general.architecture",
    "general.license",
    "general.license.link",
    "general.size_label",
    "general.file_type",
)
ARCH_KEYS = (
    "block_count",
    "context_length",
    "embedding_length",
    "attention.head_count",
    "attention.head_count_kv",
    "attention.key_length",
    "attention.value_length",
    "attention.key_length_swa",
    "attention.value_length_swa",
    "attention.sliding_window",
    "attention.sliding_window_pattern",
    "attention.shared_kv_layers",
    "expert_count",
    "expert_used_count",
)
CHAT_TEMPLATE = "tokenizer.chat_template"


class GgufError(Exception):
    """Not a GGUF file, or a header that ends early."""


class Reader(Protocol):
    def read(self, n: int, /) -> bytes: ...


class RangeReader:
    """A forward reader over `fetch(start, end_inclusive)`: it asks for `chunk` bytes at a time and keeps what it has not consumed."""

    def __init__(self, fetch: Callable[[int, int], bytes], chunk: int = CHUNK) -> None:
        self._fetch = fetch
        self._chunk = chunk
        self._buf = b""
        self._base = 0
        self._pos = 0
        self.fetched = 0

    def read(self, n: int, /) -> bytes:
        while self._pos + n > self._base + len(self._buf):
            start = self._base + len(self._buf)
            data = self._fetch(start, start + max(self._chunk, n) - 1)
            if not data:
                raise GgufError("the header ends at byte %d" % start)
            self.fetched += len(data)
            keep = self._pos - self._base
            self._buf = self._buf[keep:] + data
            self._base += keep
        off = self._pos - self._base
        self._pos += n
        return self._buf[off : off + n]


class FileReader:
    """A reader over an open binary file; the same `read` contract as `RangeReader`."""

    def __init__(self, handle: IO[bytes]) -> None:
        self._handle = handle
        self.fetched = 0

    def read(self, n: int, /) -> bytes:
        data = self._handle.read(n)
        if len(data) != n:
            raise GgufError("the header ends early")
        self.fetched += n
        return data


def _unpack(reader: Reader, fmt: str) -> Any:
    return struct.unpack("<" + fmt, reader.read(struct.calcsize("<" + fmt)))[0]


def _string(reader: Reader) -> str:
    return reader.read(_unpack(reader, "Q")).decode("utf-8", "replace")


def _value(reader: Reader, kind: int, keep: bool) -> Any:
    if kind in SCALARS:
        return _unpack(reader, SCALARS[kind])
    if kind == STRING:
        return _string(reader)
    if kind != ARRAY:
        raise GgufError("unknown value type %d" % kind)
    item, count = _unpack(reader, "I"), _unpack(reader, "Q")
    if item in SCALARS:
        raw = reader.read(struct.calcsize("<" + SCALARS[item]) * count)
        if not keep or count > KEEP_ARRAY:
            return "[%d items]" % count
        return list(struct.unpack("<%d%s" % (count, SCALARS[item]), raw))
    items = [_value(reader, item, keep) for _ in range(count)]
    return items if keep and count <= KEEP_ARRAY else "[%d items]" % count


def read_header(reader: Reader) -> dict[str, Any]:
    """The wanted keys of the header: `general.*`, the architecture's `ARCH_KEYS`, and `tools`/`template_chars` for the chat template.

    `tools` is true when the template names tool calls, the evidence the catalog's `tool_calling.template` records.
    """
    if reader.read(4) != MAGIC:
        raise GgufError("not a GGUF file")
    _unpack(reader, "I")
    _unpack(reader, "Q")
    count = _unpack(reader, "Q")
    found: dict[str, Any] = {}
    arch = ""
    for _ in range(count):
        key = _string(reader)
        kind = _unpack(reader, "I")
        wanted = (
            key in GENERAL or key == CHAT_TEMPLATE or (arch != "" and key.startswith(arch + "."))
        )
        value = _value(reader, kind, wanted)
        if key == "general.architecture":
            arch = str(value)
        if key == CHAT_TEMPLATE and isinstance(value, str):
            found["template_chars"] = len(value)
            found["tools"] = "tool" in value
        elif wanted and (key in GENERAL or key[len(arch) + 1 :] in ARCH_KEYS):
            found[key] = value
    return found


def arch_key(meta: dict[str, Any], name: str, default: Any = None) -> Any:
    """`<architecture>.<name>` from a `read_header` result."""
    return meta.get("%s.%s" % (meta.get("general.architecture", ""), name), default)


def kv_block(meta: dict[str, Any]) -> dict[str, Any]:
    """The catalog's `kv` object from a header (Design C; discovery 12 section 2.2).

    A model with no sliding-window layers repeats its global key and value lengths for the sliding-window ones and has a zero window with an all-global pattern, which is how the fixture catalog and `sizing.ts` read it. An architecture that stores one KV-head count (an embedding model) is expanded to one per layer.
    """
    layers = int(arch_key(meta, "block_count", 0))
    if layers < 1:
        raise GgufError("the header carries no block_count")
    heads_kv = arch_key(meta, "attention.head_count_kv")
    if heads_kv is None:
        heads_kv = arch_key(meta, "attention.head_count", 1)
    per_layer = (
        [int(heads_kv)] * layers if isinstance(heads_kv, int) else [int(h) for h in heads_kv]
    )
    heads = int(arch_key(meta, "attention.head_count", 0)) or max(per_layer) or 1
    key_len = (
        int(arch_key(meta, "attention.key_length", 0))
        or int(arch_key(meta, "embedding_length", 0)) // heads
    )
    value_len = int(arch_key(meta, "attention.value_length", 0)) or key_len
    window = int(arch_key(meta, "attention.sliding_window", 0))
    pattern = arch_key(meta, "attention.sliding_window_pattern")
    swa = [int(bool(p)) for p in pattern] if isinstance(pattern, list) else [0] * layers
    return {
        "block_count": layers,
        "shared_kv_layers": int(arch_key(meta, "attention.shared_kv_layers", 0)),
        "head_count_kv": per_layer,
        "key_length": key_len,
        "value_length": value_len,
        "key_length_swa": int(arch_key(meta, "attention.key_length_swa", 0)) or key_len,
        "value_length_swa": int(arch_key(meta, "attention.value_length_swa", 0)) or value_len,
        "sliding_window": window,
        "swa_pattern": swa,
    }

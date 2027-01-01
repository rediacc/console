"""ML-DSA-65 (FIPS 204, pure mode with a context string) in plain Python: the public key of a 32-byte seed, signing and verification.

WHY PLAIN PYTHON. The release manifest is checked by `check_edge_manifest` and `check_stable_manifest` inside cd-release-stable.yml, on a runner that installs no Node, and neither the system `cryptography` (46) nor the standard library has ML-DSA. Signing happens once per release on the operator's machine. So both directions are written here against FIPS 204 itself, with nothing but `hashlib` (SHAKE128, SHAKE256, SHA-256).

THE ORACLE. Node's WebCrypto ML-DSA-65 (`packages/shared/src/config-crypto/mldsa65.ts`) produced the vectors in `.ci/rediacc_ci/tests/test_manifest_signature.py`: the public key of a fixed seed must come out byte for byte, a Node signature must verify here, and a signature made here must verify in Node (checked when the vectors were written). The algorithm numbers in the comments are FIPS 204's.

NOT CONSTANT TIME. Python integers leak timing. That is acceptable for one signature per release on the operator's own machine, and verification handles public data only.

The key id is the first 16 hex characters of SHA-256("ML-DSA-65" || raw public key), the same id `mldsaKeyId` computes in TypeScript and renet's `pqsig` in Go.
"""

from __future__ import annotations

import hashlib
import os
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

ALGORITHM = "ML-DSA-65"

Q = 8380417
N = 256
D = 13
TAU = 49
LAMBDA = 192
GAMMA1 = 1 << 19
GAMMA2 = (Q - 1) // 32
K = 6
L = 5
ETA = 4
BETA = TAU * ETA
OMEGA = 55

C_TILDE_BYTES = LAMBDA // 4
T1_BITS = (Q - 1).bit_length() - D
Z_BITS = (2 * GAMMA1 - 1).bit_length()
W1_BITS = ((Q - 1) // (2 * GAMMA2) - 1).bit_length()
SEED_BYTES = 32
RND_BYTES = 32
PUBLIC_KEY_BYTES = 32 + K * N * T1_BITS // 8
SIGNATURE_BYTES = C_TILDE_BYTES + L * N * Z_BITS // 8 + OMEGA + K
MAX_CONTEXT_BYTES = 255

_ZETA = 1753
# 256^-1 mod q (Algorithm 42, line 21).
_N_INV = 8347681
_HINT_MOD = (Q - 1) // (2 * GAMMA2)

Poly = list[int]
Vec = list[Poly]


def _bitrev8(value: int) -> int:
    return int(format(value, "08b")[::-1], 2)


_ZETAS = [pow(_ZETA, _bitrev8(i), Q) for i in range(N)]


class _Xof:
    """A SHAKE output read front to back. `hashlib` has no incremental squeeze, so the stream is recomputed longer when a read runs past what is held; every longer digest starts with the shorter one."""

    def __init__(self, digest: Callable[[int], bytes], block: int) -> None:
        self._digest = digest
        self._block = block
        self._buf = b""
        self._pos = 0

    def read(self, count: int) -> bytes:
        while self._pos + count > len(self._buf):
            self._buf = self._digest(len(self._buf) + 8 * self._block)
        out = self._buf[self._pos : self._pos + count]
        self._pos += count
        return out


def _shake256(data: bytes, length: int) -> bytes:
    return hashlib.shake_256(data).digest(length)


def key_id(public_key_bytes: bytes) -> str:
    """The 16-hex key id of a raw ML-DSA-65 public key."""
    if len(public_key_bytes) != PUBLIC_KEY_BYTES:
        raise ValueError(
            "an ML-DSA-65 public key is %d bytes, not %d"
            % (PUBLIC_KEY_BYTES, len(public_key_bytes))
        )
    return hashlib.sha256(ALGORITHM.encode("ascii") + public_key_bytes).hexdigest()[:16]


# --------------------------------------------------------------------------- NTT (Algorithms 41, 42)


def _ntt(poly: Sequence[int]) -> Poly:
    a = [x % Q for x in poly]
    m = 0
    length = 128
    while length >= 1:
        start = 0
        while start < N:
            m += 1
            zeta = _ZETAS[m]
            for j in range(start, start + length):
                t = zeta * a[j + length] % Q
                a[j + length] = (a[j] - t) % Q
                a[j] = (a[j] + t) % Q
            start += 2 * length
        length //= 2
    return a


def _intt(poly: Sequence[int]) -> Poly:
    w = list(poly)
    m = N
    length = 1
    while length < N:
        start = 0
        while start < N:
            m -= 1
            zeta = Q - _ZETAS[m]
            for j in range(start, start + length):
                t = w[j]
                w[j] = (t + w[j + length]) % Q
                w[j + length] = zeta * (t - w[j + length]) % Q
            start += 2 * length
        length *= 2
    return [_N_INV * x % Q for x in w]


def _pointwise(a: Poly, b: Poly) -> Poly:
    return [x * y % Q for x, y in zip(a, b, strict=True)]


def _row_times(row: Vec, vec_hat: Vec) -> Poly:
    """The NTT-domain inner product of one row of A with a vector."""
    acc = [0] * N
    for a, b in zip(row, vec_hat, strict=True):
        for i in range(N):
            acc[i] += a[i] * b[i]
    return [x % Q for x in acc]


def _centered(x: int, modulus: int) -> int:
    """`x mod± modulus`: the representative in (-modulus/2, modulus/2]."""
    r = x % modulus
    return r - modulus if r > modulus // 2 else r


# --------------------------------------------------------------------------- sampling (Algorithms 29-34)


def _rej_ntt_poly(seed: bytes) -> Poly:
    xof = _Xof(hashlib.shake_128(seed).digest, 168)
    out: Poly = []
    while len(out) < N:
        b0, b1, b2 = xof.read(3)
        value = ((b2 & 0x7F) << 16) | (b1 << 8) | b0
        if value < Q:
            out.append(value)
    return out


def _rej_bounded_poly(seed: bytes) -> Poly:
    xof = _Xof(hashlib.shake_256(seed).digest, 136)
    out: Poly = []
    while len(out) < N:
        byte = xof.read(1)[0]
        for half in (byte & 0x0F, byte >> 4):
            if half < 9 and len(out) < N:
                out.append(ETA - half)
    return out


def _expand_a(rho: bytes) -> list[Vec]:
    return [[_rej_ntt_poly(rho + bytes([s, r])) for s in range(L)] for r in range(K)]


def _expand_s(rho: bytes) -> tuple[Vec, Vec]:
    s1 = [_rej_bounded_poly(rho + r.to_bytes(2, "little")) for r in range(L)]
    s2 = [_rej_bounded_poly(rho + (r + L).to_bytes(2, "little")) for r in range(K)]
    return s1, s2


def _expand_mask(rho: bytes, kappa: int) -> Vec:
    size = N * Z_BITS // 8
    return [
        _bit_unpack(_shake256(rho + (kappa + r).to_bytes(2, "little"), size), GAMMA1 - 1, GAMMA1)
        for r in range(L)
    ]


def _sample_in_ball(seed: bytes) -> Poly:
    xof = _Xof(hashlib.shake_256(seed).digest, 136)
    signs = int.from_bytes(xof.read(8), "little")
    c = [0] * N
    for i in range(N - TAU, N):
        j = xof.read(1)[0]
        while j > i:
            j = xof.read(1)[0]
        c[i] = c[j]
        c[j] = -1 if (signs >> (i + TAU - N)) & 1 else 1
    return c


# --------------------------------------------------------------------------- packing (Algorithms 16-28)


def _simple_bit_pack(poly: Sequence[int], bits: int) -> bytes:
    acc = 0
    for i, value in enumerate(poly):
        acc |= value << (i * bits)
    return acc.to_bytes(N * bits // 8, "little")


def _simple_bit_unpack(data: bytes, bits: int) -> Poly:
    acc = int.from_bytes(data, "little")
    mask = (1 << bits) - 1
    return [(acc >> (i * bits)) & mask for i in range(N)]


def _bit_pack(poly: Sequence[int], a: int, b: int) -> bytes:
    return _simple_bit_pack([b - x for x in poly], (a + b).bit_length())


def _bit_unpack(data: bytes, a: int, b: int) -> Poly:
    return [b - x for x in _simple_bit_unpack(data, (a + b).bit_length())]


def _hint_bit_pack(hint: Vec) -> bytes:
    out = bytearray(OMEGA + K)
    index = 0
    for i in range(K):
        for j in range(N):
            if hint[i][j]:
                out[index] = j
                index += 1
        out[OMEGA + i] = index
    return bytes(out)


def _hint_bit_unpack(data: bytes) -> Vec | None:
    hint = [[0] * N for _ in range(K)]
    index = 0
    for i in range(K):
        end = data[OMEGA + i]
        if end < index or end > OMEGA:
            return None
        first = index
        while index < end:
            if index > first and data[index - 1] >= data[index]:
                return None
            hint[i][data[index]] = 1
            index += 1
    if any(data[i] for i in range(index, OMEGA)):
        return None
    return hint


def _pk_encode(rho: bytes, t1: Vec) -> bytes:
    return rho + b"".join(_simple_bit_pack(p, T1_BITS) for p in t1)


def _pk_decode(pk: bytes) -> tuple[bytes, Vec]:
    size = N * T1_BITS // 8
    t1 = [_simple_bit_unpack(pk[32 + i * size : 32 + (i + 1) * size], T1_BITS) for i in range(K)]
    return pk[:32], t1


def _sig_encode(c_tilde: bytes, z: Vec, hint: Vec) -> bytes:
    packed = b"".join(_bit_pack(p, GAMMA1 - 1, GAMMA1) for p in z)
    return c_tilde + packed + _hint_bit_pack(hint)


def _sig_decode(sig: bytes) -> tuple[bytes, Vec, Vec | None]:
    size = N * Z_BITS // 8
    body = sig[C_TILDE_BYTES:]
    z = [_bit_unpack(body[i * size : (i + 1) * size], GAMMA1 - 1, GAMMA1) for i in range(L)]
    return sig[:C_TILDE_BYTES], z, _hint_bit_unpack(body[L * size :])


def _w1_encode(w1: Vec) -> bytes:
    return b"".join(_simple_bit_pack(p, W1_BITS) for p in w1)


# --------------------------------------------------------------------------- rounding (Algorithms 35-40)


def _power2round(r: int) -> tuple[int, int]:
    rp = r % Q
    r0 = _centered(rp, 1 << D)
    return (rp - r0) >> D, r0


def _decompose(r: int) -> tuple[int, int]:
    rp = r % Q
    r0 = _centered(rp, 2 * GAMMA2)
    if rp - r0 == Q - 1:
        return 0, r0 - 1
    return (rp - r0) // (2 * GAMMA2), r0


def _use_hint(h: int, r: int) -> int:
    r1, r0 = _decompose(r)
    if h and r0 > 0:
        return (r1 + 1) % _HINT_MOD
    if h:
        return (r1 - 1) % _HINT_MOD
    return r1


def _inf_norm(vec: Vec) -> int:
    return max(abs(x) for p in vec for x in p)


# --------------------------------------------------------------------------- the operations (Algorithms 2, 3, 6, 7, 8)


def _formatted(message: bytes, context: bytes) -> bytes:
    if len(context) > MAX_CONTEXT_BYTES:
        raise ValueError("an ML-DSA context is at most %d bytes" % MAX_CONTEXT_BYTES)
    return bytes([0, len(context)]) + context + message


class _PrivateKey:
    """KeyGen_internal (Algorithm 6) of a seed, kept in the NTT domain the signer uses."""

    def __init__(self, seed: bytes) -> None:
        if len(seed) != SEED_BYTES:
            raise ValueError("an ML-DSA-65 seed is %d bytes, not %d" % (SEED_BYTES, len(seed)))
        expanded = _shake256(seed + bytes([K, L]), 128)
        rho, rho_prime, self.key = expanded[:32], expanded[32:96], expanded[96:]
        self.a_hat = _expand_a(rho)
        s1, s2 = _expand_s(rho_prime)
        self.s1_hat = [_ntt(p) for p in s1]
        self.s2_hat = [_ntt(p) for p in s2]
        t1: Vec = []
        t0: Vec = []
        for i in range(K):
            product = _intt(_row_times(self.a_hat[i], self.s1_hat))
            pairs = [_power2round(x + y) for x, y in zip(product, s2[i], strict=True)]
            t1.append([hi for hi, _ in pairs])
            t0.append([lo for _, lo in pairs])
        self.t0_hat = [_ntt(p) for p in t0]
        self.public_key = _pk_encode(rho, t1)
        self.tr = _shake256(self.public_key, 64)

    def sign(self, formatted: bytes, rnd: bytes) -> bytes:
        """Sign_internal (Algorithm 7)."""
        mu = _shake256(self.tr + formatted, 64)
        rho_pp = _shake256(self.key + rnd + mu, 64)
        kappa = 0
        while True:
            y = _expand_mask(rho_pp, kappa)
            kappa += L
            y_hat = [_ntt(p) for p in y]
            w = [_intt(_row_times(self.a_hat[i], y_hat)) for i in range(K)]
            w1 = [[_decompose(x)[0] for x in p] for p in w]
            c_tilde = _shake256(mu + _w1_encode(w1), C_TILDE_BYTES)
            c_hat = _ntt(_sample_in_ball(c_tilde))
            cs1 = [[_centered(x, Q) for x in _intt(_pointwise(c_hat, p))] for p in self.s1_hat]
            cs2 = [[_centered(x, Q) for x in _intt(_pointwise(c_hat, p))] for p in self.s2_hat]
            z = [[a + b for a, b in zip(y[j], cs1[j], strict=True)] for j in range(L)]
            r = [[a - b for a, b in zip(w[i], cs2[i], strict=True)] for i in range(K)]
            r0 = [[_decompose(x)[1] for x in p] for p in r]
            if _inf_norm(z) >= GAMMA1 - BETA or _inf_norm(r0) >= GAMMA2 - BETA:
                continue
            ct0 = [[_centered(x, Q) for x in _intt(_pointwise(c_hat, p))] for p in self.t0_hat]
            # MakeHint(-ct0, w - cs2 + ct0) (Algorithm 39): HighBits(r + ct0) against HighBits(r).
            hint = [
                [
                    int(_decompose(r[i][n] + ct0[i][n])[0] != _decompose(r[i][n])[0])
                    for n in range(N)
                ]
                for i in range(K)
            ]
            if _inf_norm(ct0) >= GAMMA2 or sum(map(sum, hint)) > OMEGA:
                continue
            return _sig_encode(c_tilde, z, hint)


def public_key(seed: bytes) -> bytes:
    """The raw 1952-byte public key of a 32-byte seed (ML-DSA.KeyGen_internal)."""
    return _PrivateKey(seed).public_key


def sign(seed: bytes, message: bytes, context: bytes, rnd: bytes | None = None) -> bytes:
    """ML-DSA.Sign (Algorithm 2) of `message` under `context`: hedged with fresh randomness unless `rnd` (32 bytes) is given."""
    if rnd is None:
        rnd = os.urandom(RND_BYTES)
    if len(rnd) != RND_BYTES:
        raise ValueError("rnd is %d bytes, not %d" % (RND_BYTES, len(rnd)))
    return _PrivateKey(seed).sign(_formatted(message, context), rnd)


def verify(public_key_bytes: bytes, message: bytes, signature: bytes, context: bytes) -> bool:
    """ML-DSA.Verify (Algorithms 3 and 8). A wrong length, context, key or message answers False; nothing raises."""
    if (
        len(public_key_bytes) != PUBLIC_KEY_BYTES
        or len(signature) != SIGNATURE_BYTES
        or len(context) > MAX_CONTEXT_BYTES
    ):
        return False
    rho, t1 = _pk_decode(public_key_bytes)
    c_tilde, z, hint = _sig_decode(signature)
    if hint is None or _inf_norm(z) >= GAMMA1 - BETA:
        return False
    a_hat = _expand_a(rho)
    mu = _shake256(_shake256(public_key_bytes, 64) + _formatted(message, context), 64)
    c_hat = _ntt(_sample_in_ball(c_tilde))
    z_hat = [_ntt(p) for p in z]
    w1: Vec = []
    for i in range(K):
        ct1 = _pointwise(c_hat, _ntt([x << D for x in t1[i]]))
        approx = _intt([(a - b) % Q for a, b in zip(_row_times(a_hat[i], z_hat), ct1, strict=True)])
        w1.append([_use_hint(h, x) for h, x in zip(hint[i], approx, strict=True)])
    return _shake256(mu + _w1_encode(w1), C_TILDE_BYTES) == c_tilde

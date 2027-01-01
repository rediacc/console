"""Seal and open D1 exports from Python, through `scripts/ops/d1-export-seal.ts` (agent/plans/PLAN-d1-recovery-readiness.md Design 1-3, box DR2).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.export_seal --check-recipients [--allow-test] [<recipients.json>]

The CLI is the one implementation of the RDX1 format (`packages/shared/src/backup/export-seal.ts`); this module only builds argv lists for it (no shell) and reads its exit codes: 0 done, 1 the sealed file is refused, 2 usage or input error, 3 any other failure. A private key goes to `open --key -` on stdin, so it never touches a file or an argv. Neither the key nor any plaintext reaches a log line: a failure carries the CLI's one stderr line, which by its own contract names only an error code and a reason.

`--check-recipients` refuses (rc 1) a recipients file with fewer than two recipients or a fingerprint that does not match its key; the fingerprint is recomputed here (first 8 bytes of SHA-256 over the SPKI DER), not taken from the CLI. It also refuses the throwaway test keys, whose private halves are public, unless `--allow-test` is given; only a bench target may seal to them.
"""

from __future__ import annotations

import base64
import dataclasses
import hashlib
import json
import pathlib
import subprocess
import sys

from rediacc_ci import paths

CLI_REL = "scripts/ops/d1-export-seal.ts"
RECIPIENTS_REL = ".ci/config/d1-export-recipients.json"
MIN_RECIPIENTS = 2
EXIT_REFUSED = 1
EXIT_INPUT = 2
EXIT_OTHER = 3
# The DER prefix of an X25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it.
SPKI_X25519_PREFIX = bytes.fromhex("302a300506032b656e032100")
# The two keys of packages/shared/src/backup/__tests__/fixtures/export-seal/vector.json. Their private halves are public, so a file that lists one is a test file whether or not the entry says so.
TEST_FINGERPRINTS = frozenset({"45cffceab73d867f", "8409d670f00bfd8f"})


class SealError(Exception):
    def __init__(self, message: str, rc: int) -> None:
        super().__init__(message)
        self.rc = rc


@dataclasses.dataclass(frozen=True)
class Sealed:
    database: str
    stamp: str
    bookmark: str
    recipients: tuple[str, ...]
    bytes_in: int
    bytes_out: int
    sha256: str


def cli_argv(*args: str) -> list[str]:
    root = paths.repo_root()
    return [str(root / "node_modules" / ".bin" / "tsx"), str(root / CLI_REL), *args]


def _run(args: list[str], stdin: str | None = None) -> str:
    proc = subprocess.run(
        cli_argv(*args),
        input=stdin,
        capture_output=True,
        text=True,
        cwd=paths.repo_root(),
        check=False,
    )
    if proc.returncode != 0:
        first = (proc.stderr.strip().splitlines() or ["(no message)"])[0]
        raise SealError(
            "d1-export-seal %s exited %d: %s" % (args[0], proc.returncode, first), proc.returncode
        )
    return proc.stdout


def fingerprint_of_spki(der: bytes) -> str:
    return hashlib.sha256(der).digest()[:8].hex()


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _entry_problems(i: int, entry: object, seen: set[str]) -> list[str]:
    spki = entry.get("spki") if isinstance(entry, dict) else None
    fp = entry.get("fingerprint") if isinstance(entry, dict) else None
    if not isinstance(spki, str) or not isinstance(fp, str):
        return ['recipient %d needs string "spki" and "fingerprint"' % i]
    try:
        der = base64.b64decode(spki, validate=True)
    except ValueError:
        return ["recipient %d: spki is not base64" % i]
    if len(der) != 44 or not der.startswith(SPKI_X25519_PREFIX):
        return ["recipient %d: spki is not an X25519 public key" % i]
    problems = []
    actual = fingerprint_of_spki(der)
    if actual != fp.lower():
        problems.append(
            "recipient %d: fingerprint %s does not match its key (%s)" % (i, fp, actual)
        )
    if actual in seen:
        problems.append("recipient %d: the same key is listed twice" % i)
    seen.add(actual)
    return problems


def check_recipients(path: pathlib.Path) -> list[str]:
    """Every problem of a recipients file; empty means it may be sealed to."""
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return ["%s cannot be read as JSON (%s)" % (path, type(exc).__name__)]
    entries = doc.get("recipients") if isinstance(doc, dict) else None
    if not isinstance(entries, list):
        return ['%s has no "recipients" array' % path]
    problems = []
    if len(entries) < MIN_RECIPIENTS:
        problems.append(
            "%d recipient(s); at least %d are required" % (len(entries), MIN_RECIPIENTS)
        )
    seen: set[str] = set()
    for i, entry in enumerate(entries):
        problems += _entry_problems(i, entry, seen)
    return problems


def holds_test_keys(path: pathlib.Path) -> bool:
    """True when an entry is marked `"test": true` or is one of the public test keys. An unreadable file answers False: `check_recipients` is what refuses it."""
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    entries = doc.get("recipients") if isinstance(doc, dict) else None
    return isinstance(entries, list) and any(
        isinstance(e, dict) and (e.get("test") is True or e.get("fingerprint") in TEST_FINGERPRINTS)
        for e in entries
    )


def seal(
    src: pathlib.Path,
    dest: pathlib.Path,
    recipients: pathlib.Path,
    *,
    database: str,
    bookmark: str,
) -> Sealed:
    """Seal `src` to every recipient of `recipients` into `dest`. Refuses before the CLI runs when the recipients file has a problem."""
    problems = check_recipients(recipients)
    if problems:
        raise SealError("recipients refused: %s" % "; ".join(problems), EXIT_INPUT)
    out = _run(
        [
            "seal",
            "--recipients", str(recipients),
            "--db", database,
            "--bookmark", bookmark,
            "--in", str(src),
            "--out", str(dest),
        ]
    )  # fmt: skip
    data = json.loads(out)
    return Sealed(
        database=data["database"],
        stamp=data["stamp"],
        bookmark=data["bookmark"],
        recipients=tuple(data["recipients"]),
        bytes_in=int(data["bytesIn"]),
        bytes_out=int(data["bytesOut"]),
        sha256=data["sha256"],
    )


def open_(src: pathlib.Path, dest: pathlib.Path, private_key_pem: str) -> dict:
    """Open `src` into `dest` with the PKCS#8 PEM passed on stdin; `dest` appears only after the last chunk verifies."""
    return json.loads(
        _run(["open", "--key", "-", "--in", str(src), "--out", str(dest)], private_key_pem)
    )


def main(argv: list[str]) -> int:
    allow_test = "--allow-test" in argv
    argv = [a for a in argv if a != "--allow-test"]
    if not argv or argv[0] != "--check-recipients" or len(argv) > 2:
        print(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.ops.export_seal --check-recipients [--allow-test] [<recipients.json>]",
            file=sys.stderr,
        )
        return 2
    path = pathlib.Path(argv[1]) if len(argv) == 2 else paths.repo_root() / RECIPIENTS_REL
    problems = check_recipients(path)
    if not allow_test and holds_test_keys(path):
        problems.append(
            "it lists a test key whose private half is public; only a bench target may seal to it (--allow-test)"
        )
    for p in problems:
        print("x %s" % p, file=sys.stderr)
    if problems:
        return 1
    print("recipients ok: %s" % path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

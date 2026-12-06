#!/usr/bin/env python3
"""Store the clipboard's content in Bitwarden Secrets Manager entries.

Usage: scripts/dev/bws-put-clipboard.py NAME [NAME ...]
       scripts/dev/bws-put-clipboard.py --watch 'LABEL:NAME,NAME' ['LABEL:NAME,...' ...]

The first form stores what the clipboard holds now in every NAME. The second clears the clipboard, then for each group prints its LABEL and waits (up to 10 minutes) for a new clipboard value, so a run of secrets needs only one copy click each.

A value goes through a 0600 file to `bws_env put --from-file` (a path, so the value is on neither argv nor stdout); the file is shredded and the clipboard cleared after each store. The value is never printed, only its length in bytes. An entry that does not exist yet is created. Only a trailing line end is dropped from the copy; a value with any other surrounding whitespace, a line break inside, or over 512 bytes is refused, and the clipboard is cleared on a refusal too.
"""

import contextlib
import os
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WAIT_SECONDS = 600


def read_clipboard() -> bytes:
    """The clipboard's text, from Wayland first and the X11 selection second, with only a trailing line end dropped."""
    for cmd in (["wl-paste", "--no-newline"], ["xclip", "-o", "-selection", "clipboard"]):
        try:
            out = subprocess.run(cmd, capture_output=True, check=False, timeout=5).stdout
            # One line end only: `rstrip` would drop every trailing CR and LF in silence.
            out = out.removesuffix(b"\n").removesuffix(b"\r") if out.endswith(b"\n") else out
        except (FileNotFoundError, subprocess.TimeoutExpired):
            continue
        if out:
            return out
    return b""


def clear_clipboard() -> bool:
    """True when a clipboard tool cleared it (Wayland or X11)."""
    cleared = False
    with contextlib.suppress(FileNotFoundError):
        cleared = subprocess.run(["wl-copy", "--clear"], check=False).returncode == 0
    with contextlib.suppress(FileNotFoundError, subprocess.TimeoutExpired):
        cleared = (
            subprocess.run(
                ["xclip", "-selection", "clipboard", "-i", "/dev/null"], check=False, timeout=5
            ).returncode
            == 0
            or cleared
        )
    return cleared


def one_secret(value: bytes) -> str | None:
    """None when the value looks like one secret, else the refusal reason."""
    if not value:
        return "clipboard is empty"
    if b"\n" in value or b"\r" in value:
        return "refused: the clipboard holds several lines, not one secret"
    if len(value) > 512:
        return f"refused: the clipboard holds {len(value)} bytes, over the 512-byte limit for one secret"
    if value != value.strip():
        return "refused: the clipboard value has surrounding whitespace; copy the secret alone"
    return None


def store(value: bytes, names: list[str]) -> int:
    fd, path = tempfile.mkstemp(prefix="bws-put-")
    rc = 0
    try:
        os.fchmod(fd, 0o600)
        os.write(fd, value)
        os.close(fd)
        env = dict(os.environ, PYTHONPATH=os.path.join(ROOT, ".ci"))
        for name in names:
            base = [sys.executable, "-m", "rediacc_ci.core.bws_env", "put", name]
            base += ["--from-file", path]
            res = subprocess.run(
                [*base, "--update"], check=False, cwd=ROOT, env=env, capture_output=True, text=True
            )
            if res.returncode != 0 and "not in the store" in (res.stderr + res.stdout):
                res = subprocess.run(
                    base, cwd=ROOT, env=env, capture_output=True, text=True, check=False
                )
            status = (
                "ok"
                if res.returncode == 0
                else f"FAILED rc={res.returncode}: {res.stderr.strip()[-200:]}"
            )
            print(f"  {name}: {status}", flush=True)
            rc = rc or res.returncode
    finally:
        shred = subprocess.run(["shred", "-u", path], check=False)
        if shred.returncode != 0:
            # A failed shred leaves the plaintext in the temp file: remove it plainly and fail the run.
            print(
                f"  shred failed rc={shred.returncode}; removing {path} unshredded", file=sys.stderr
            )
            with contextlib.suppress(FileNotFoundError):
                os.unlink(path)
            rc = rc or 1
        if not clear_clipboard():
            print(
                "  the clipboard could not be cleared; it still holds the secret", file=sys.stderr
            )
            rc = rc or 1
    return rc


def watch(groups: list[str]) -> int:
    parsed = []
    for group in groups:
        label, _, names = group.partition(":")
        if not label or not names:
            print(f"bad group {group!r}: expected LABEL:NAME,NAME", file=sys.stderr)
            return 2
        parsed.append((label, [n for n in names.split(",") if n]))
    clear_clipboard()
    rc = 0
    for i, (label, names) in enumerate(parsed, 1):
        print(f"[{i}/{len(parsed)}] copy: {label}", flush=True)
        deadline = time.monotonic() + WAIT_SECONDS
        value = b""
        while time.monotonic() < deadline:
            value = read_clipboard()
            if value:
                break
            time.sleep(0.5)
        reason = one_secret(value)
        if reason:
            print(f"  {reason}; skipped (timeout or bad copy)", flush=True)
            clear_clipboard()
            rc = rc or 1
            continue
        print(f"  got {len(value)} bytes", flush=True)
        rc = store(value, names) or rc
    return rc


def main(argv: list[str]) -> int:
    if argv[:1] == ["--watch"]:
        return watch(argv[1:]) if argv[1:] else 2
    if not argv or any(n.startswith("-") for n in argv):
        print(__doc__.strip().splitlines()[2], file=sys.stderr)
        return 2
    value = read_clipboard()
    reason = one_secret(value)
    if reason:
        print(reason, file=sys.stderr)
        if value and not clear_clipboard():
            print("the clipboard could not be cleared; it still holds the value", file=sys.stderr)
        return 1
    print(f"clipboard: {len(value)} bytes")
    return store(value, argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

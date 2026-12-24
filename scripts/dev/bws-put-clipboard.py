#!/usr/bin/env python3
"""Store the clipboard's content in Bitwarden Secrets Manager entries.

Usage: scripts/dev/bws-put-clipboard.py NAME [NAME ...]
       scripts/dev/bws-put-clipboard.py --watch 'LABEL:NAME,NAME' ['LABEL:NAME,...' ...]

The first form stores what the clipboard holds now in every NAME. The second clears the clipboard, then for each group prints its LABEL and waits (up to 10 minutes) for a new clipboard value, so a run of secrets needs only one copy click each.

A value goes through a 0600 file to `bws_env put --from-file` (a path, so the value is on neither argv nor stdout); the file is shredded and the clipboard cleared after each store. A shred or clipboard clear that fails is named on stderr and makes the run exit 1; a --watch run whose first clear fails stops before reading. The value is never printed, only its length in bytes. An entry that does not exist yet is created. A value that is stored but not in OpenBao, or not read back, is said to be stored, with what is left to do, and the run exits non-zero. Only a trailing line end is dropped from the copy; a value with any other surrounding whitespace, a line break inside, or over 512 bytes is refused, and the clipboard is cleared on a refusal too.
"""

import importlib
import importlib.util
import os
import pathlib
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_SPEC = importlib.util.spec_from_file_location(
    "_rediacc_paths", pathlib.Path(ROOT) / ".ci" / "rediacc_ci" / "paths.py"
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("cannot load the bootstrap module")
_PATHS = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_PATHS)
_PATHS.on_sys_path(pathlib.Path(ROOT) / ".ci")
_BWS_ENV = importlib.import_module("rediacc_ci.core.bws_env")
stored_note, unstored_note = _BWS_ENV.stored_note, _BWS_ENV.unstored_note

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


def clear_clipboard() -> str | None:
    """Clear the Wayland and the X11 clipboard. None when at least one tool cleared it; else the reason none did, naming each tool and its failure."""
    failures = []
    cleared = False
    for cmd in (["wl-copy", "--clear"], ["xclip", "-selection", "clipboard", "-i", "/dev/null"]):
        try:
            rc = subprocess.run(cmd, check=False, timeout=5).returncode
        except FileNotFoundError:
            failures.append(f"{cmd[0]} is not installed")
            continue
        except subprocess.TimeoutExpired:
            failures.append(f"{cmd[0]} timed out")
            continue
        if rc == 0:
            cleared = True
        else:
            failures.append(f"{cmd[0]} failed (rc={rc})")
    return None if cleared else "; ".join(failures)


def remove_secret_file(path: str) -> str | None:
    """Shred the temp file holding the secret. None when `shred -u` succeeded; else the reason, after a plain unlink as the fallback (the file is gone but was not overwritten) or, when that fails too, with the path that still holds the secret."""
    try:
        rc = subprocess.run(["shred", "-u", path], check=False, timeout=60).returncode
        reason = None if rc == 0 else f"shred -u failed (rc={rc})"
    except FileNotFoundError:
        reason = "shred is not installed"
    except subprocess.TimeoutExpired:
        reason = "shred -u timed out"
    if reason is None:
        return None
    try:
        os.unlink(path)
    except FileNotFoundError:
        return f"{reason}; {path} is already gone"
    except OSError as exc:
        return f"{reason}; the secret is still in {path} ({exc})"
    return f"{reason}; {path} was unlinked without being overwritten"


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
            note = stored_note(res.returncode)
            if note is None:
                status = f"FAILED, {unstored_note(res.returncode)}: {res.stderr.strip()[-600:]}"
            else:
                status = f"stored. {note}\n{res.stderr.strip()[-600:]}" if note else "ok"
            print(f"  {name}: {status}", flush=True)
            rc = rc or res.returncode
    finally:
        shred_problem = remove_secret_file(path)
        clear_problem = clear_clipboard()
        # Reported here so a bws put that raised still names a leftover secret.
        if shred_problem:
            print(f"  WARNING: {shred_problem}", file=sys.stderr, flush=True)
        if clear_problem:
            print(
                f"  WARNING: the clipboard still holds the secret: {clear_problem}",
                file=sys.stderr,
                flush=True,
            )
    return rc or (1 if shred_problem or clear_problem else 0)


def watch(groups: list[str]) -> int:
    parsed: list[tuple[str, list[str]]] = []
    for group in groups:
        label, _, raw_names = group.partition(":")
        name_list = [n for n in raw_names.split(",") if n]
        if not label or not name_list or any(n.startswith("-") for n in name_list):
            print(
                f"bad group {group!r}: expected LABEL:NAME,NAME with a label and at least one name"
                " (no names to store under, and a name may not start with -)",
                file=sys.stderr,
            )
            return 2
        parsed.append((label, name_list))
    problem = clear_clipboard()
    if problem:
        print(
            f"the clipboard could not be cleared ({problem}); stopping, since a stale value would be stored under the first label",
            file=sys.stderr,
        )
        return 1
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
            problem = clear_clipboard()
            if problem:
                print(f"  WARNING: the clipboard was not cleared: {problem}", file=sys.stderr)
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
        if value and clear_clipboard():
            print("the clipboard could not be cleared; it still holds the value", file=sys.stderr)
        return 1
    print(f"clipboard: {len(value)} bytes")
    return store(value, argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

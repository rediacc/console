#!/usr/bin/env python3
"""Store the clipboard's content in one or more Bitwarden Secrets Manager entries.

Usage: scripts/dev/bws-put-clipboard.py NAME [NAME ...]

Copy a secret in the browser, then run this. The clipboard is read with
wl-paste into a 0600 file, written to every NAME through
`bws_env put --update` (the stdin-only writer, so the value is on neither
argv nor stdout), the file is shredded, and the clipboard is cleared. The
value is never printed: only its length is shown, so a wrong copy is visible.
An entry that does not exist yet is created instead of updated.
"""

import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main(names: list[str]) -> int:
    if not names or any(n.startswith("-") for n in names):
        print(__doc__.strip().splitlines()[2], file=sys.stderr)
        return 2
    value = subprocess.run(["wl-paste", "--no-newline"], capture_output=True, check=False).stdout
    value = value.strip()
    if not value:
        print("clipboard is empty", file=sys.stderr)
        return 1
    if b"\n" in value or len(value) > 512:
        print(
            f"refused: the clipboard holds {len(value)} bytes over several lines, not one secret",
            file=sys.stderr,
        )
        return 1
    print(f"clipboard: {len(value)} characters")
    fd, path = tempfile.mkstemp(prefix="bws-put-")
    rc = 0
    try:
        os.fchmod(fd, 0o600)
        os.write(fd, value)
        os.close(fd)
        env = dict(os.environ, PYTHONPATH=os.path.join(ROOT, ".ci"))
        for name in names:
            base = [
                sys.executable,
                "-m",
                "rediacc_ci.core.bws_env",
                "put",
                name,
                "--from-file",
                path,
            ]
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
            print(f"{name}: {status}")
            rc = rc or res.returncode
    finally:
        subprocess.run(["shred", "-u", path], check=False)
        subprocess.run(["wl-copy", "--clear"], check=False)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

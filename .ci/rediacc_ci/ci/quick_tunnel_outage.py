"""Runs the breakpoint lifecycle test and tells a failure of ours from an outage of Cloudflare's quick tunnels.

WHY (2026-12-30). Cloudflare's quick tunnels registered and published a URL, and Cloudflare's own name servers had no record for it (cloudflare/cloudflared issue 1835, open since 2026-12-15). The test was red in every run for that, and nothing in this repository could make it green. While the test waits, this asks a public resolver over HTTPS for the published name. A failure passes, with a warning, only when Cloudflare took the connection, the test itself says that the tunnel never answered AND every answer in that time was "no such name". One answer with a record, too few answers or any other failure keeps the red.

    python3 -m rediacc_ci.ci.quick_tunnel_outage -- <test command...>
"""

from __future__ import annotations

import http.client
import json
import os
import pathlib
import re
import subprocess
import sys
import threading

URL_RE = re.compile(r"https://([a-z0-9-]+\.trycloudflare\.com)")
NEVER_ANSWERED = "(transport never came up)"
# cloudflared's own word that Cloudflare took the connection.
REGISTERED = "Registered tunnel connection"
RESOLVER = "cloudflare-dns.com"
NXDOMAIN = 3
# Below this many answers the time was too short to call it an outage.
MIN_ANSWERS = 10
INTERVAL_S = 5.0


def lookup(host: str) -> int | None:
    """The DNS status of `host` (0 found, 3 no such name), or None when the resolver did not answer."""
    connection = http.client.HTTPSConnection(RESOLVER, timeout=5)
    try:
        connection.request(
            "GET", "/dns-query?type=A&name=" + host, headers={"Accept": "application/dns-json"}
        )
        return int(json.load(connection.getresponse())["Status"])
    except (OSError, ValueError, KeyError, http.client.HTTPException):
        return None
    finally:
        connection.close()


def published_host(folder: pathlib.Path) -> str | None:
    """The newest published name in the logs under `folder`; the test keeps cloudflared's log there while it runs."""
    logs = sorted(folder.rglob("*.log"), key=lambda p: p.stat().st_mtime, reverse=True)
    for path in logs:
        found = URL_RE.findall(path.read_text(encoding="utf-8", errors="replace"))
        if found:
            return str(found[-1])
    return None


def is_registered(folder: pathlib.Path) -> bool:
    """Whether cloudflared says in its log that Cloudflare took the connection."""
    return any(
        REGISTERED in path.read_text(encoding="utf-8", errors="replace")
        for path in folder.rglob("*.log")
    )


def is_outage(output: str, answers: list[int], registered: bool) -> bool:
    """Whether the failed test met an outage: Cloudflare took the connection, the tunnel never answered, and the name never existed."""
    return (
        registered
        and NEVER_ANSWERED in output
        and len(answers) >= MIN_ANSWERS
        and all(status == NXDOMAIN for status in answers)
    )


def main(argv: list[str]) -> int:
    command = argv[1:] if argv[:1] == ["--"] else argv
    if not command:
        print("usage: quick_tunnel_outage -- <test command...>", file=sys.stderr)
        return 2
    folder = pathlib.Path(os.environ.get("RUNNER_TEMP") or "/tmp") / "breakpoint"
    answers: list[int] = []
    registered = threading.Event()
    done = threading.Event()

    def sample() -> None:
        while not done.wait(INTERVAL_S):
            try:
                host = published_host(folder)
                if is_registered(folder):
                    registered.set()
            except OSError:
                continue
            status = lookup(host) if host else None
            if status is not None:
                answers.append(status)

    watcher = threading.Thread(target=sample, daemon=True)
    watcher.start()
    lines: list[str] = []
    with subprocess.Popen(
        command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    ) as test:
        for line in test.stdout or ():
            print(line, end="", flush=True)
            lines.append(line)
    done.set()
    watcher.join(timeout=INTERVAL_S * 2)
    if test.returncode == 0 or not is_outage("".join(lines), answers, registered.is_set()):
        return test.returncode
    print(
        "::warning title=Cloudflare quick tunnels are down::The tunnel registered, and in %d answers Cloudflare had no name for it (cloudflare/cloudflared issue 1835). The rest of the lifecycle test did not run."
        % len(answers)
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

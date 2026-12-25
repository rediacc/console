"""`install.sh` against a release host that answers 451: the country of the request is closed by law.

The installer must say that, with the address to write to, install nothing and end with an error. Any other failed download keeps its own message.
"""

from __future__ import annotations

import http.server
import subprocess
import threading
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.well_known import CONTACT_EMAIL

if typing.TYPE_CHECKING:
    import pathlib

INSTALL_SH = paths.repo_root() / "packages" / "www" / "public" / "install.sh"


def install(tmp_path: pathlib.Path, status: int) -> subprocess.CompletedProcess[str]:
    class Refuses(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            self.send_response(status)
            self.send_header("content-length", "0")
            self.end_headers()

        def do_HEAD(self) -> None:
            self.do_GET()

        def log_message(self, *_args: object) -> None:
            return

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Refuses)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        return subprocess.run(
            ["bash", str(INSTALL_SH)],
            env={
                "PATH": "/usr/local/bin:/usr/bin:/bin",
                "HOME": str(tmp_path),
                "REDIACC_RELEASES_URL": "http://127.0.0.1:%d" % server.server_port,
            },
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
    finally:
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize(("status", "closed"), [(451, True), (403, True), (404, False)])
def test_only_451_and_403_name_the_closed_places(
    tmp_path: pathlib.Path, status: int, closed: bool
) -> None:
    result = install(tmp_path, status)
    assert result.returncode == 1
    assert ("North Korea" in result.stderr) is closed
    assert (CONTACT_EMAIL in result.stderr) is closed
    assert ("Failed to fetch version information" in result.stderr) is not closed
    assert not list(tmp_path.rglob("rdc*")), "nothing may be installed"

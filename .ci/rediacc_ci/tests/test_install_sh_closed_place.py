"""The install scripts against a release host that refuses: only HTTP 451 says that the country of the request is closed by law.

The installer must say that, with the address to write to, install nothing and end with an error. Any other failed download keeps its own message, a 403 too: a proxy, a mirror or a missing file answers with it anywhere in the world. `install.sh` runs here; `install.ps1` is read, because the test machines have no PowerShell.
"""

from __future__ import annotations

import http.server
import re
import subprocess
import threading
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.well_known import CONTACT_EMAIL

if typing.TYPE_CHECKING:
    import pathlib

PUBLIC = paths.repo_root() / "packages" / "www" / "public"
INSTALL_SH = PUBLIC / "install.sh"
INSTALL_PS1 = PUBLIC / "install.ps1"


def install(
    tmp_path: pathlib.Path, status: int, *, moved: bool = False
) -> subprocess.CompletedProcess[str]:
    class Refuses(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            # The rule in front of the release files sends a closed country to a page of the website, which answers 451.
            if moved and self.path != "/closed-country":
                self.send_response(302)
                self.send_header("location", "/closed-country")
            else:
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


def refused_as_closed(result: subprocess.CompletedProcess[str]) -> bool:
    return "North Korea" in result.stderr


@pytest.mark.parametrize(
    ("status", "moved", "closed"),
    [(451, False, True), (451, True, True), (403, False, False), (404, False, False)],
)
def test_only_451_names_the_closed_places(
    tmp_path: pathlib.Path, status: int, moved: bool, closed: bool
) -> None:
    result = install(tmp_path, status, moved=moved)
    assert result.returncode == 1
    assert refused_as_closed(result) is closed
    assert (CONTACT_EMAIL in result.stderr) is closed
    assert ("Failed to fetch version information" in result.stderr) is not closed
    # curl names the status of an ordinary failure, so the reader is not left without a reason.
    assert closed or "error: %d" % status in result.stderr
    assert not list(tmp_path.rglob("rdc*")), "nothing may be installed"


def test_install_ps1_names_the_closed_places_for_451_alone() -> None:
    script = INSTALL_PS1.read_text(encoding="utf-8")
    start = script.index("function Assert-NotClosedPlace {")
    judge = script[start : script.index("\n}\n", start)]
    assert re.findall(r"StatusCode -(\w+) (\d+)", judge) == [("eq", "451")]
    assert judge.count("throw ") == 1
    assert "North Korea" in judge
    assert "StatusCode" not in script.replace(judge, ""), "no other place judges a status"
    # Every download asks it first and then says itself what failed.
    downloads = len(
        re.findall(
            r"Invoke-(?:WebRequest|RestMethod) [^|\n]*\$(?:ReleasesUrl|DownloadUrl|ChecksumUrl)",
            script,
        )
    )
    asked = re.findall(r'Assert-NotClosedPlace \$_\n\s+throw "Failed to ', script)
    assert downloads == len(asked) == 3

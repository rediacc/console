"""The web image's nginx.conf must load under the Alpine nginx the image installs.

The weekly CI run of 2026-12-13 failed Elite's "Start Elite Services" because the file set gzip_min_length, which the Alpine main nginx.conf already sets at http level, and nginx refuses a repeated directive. Reading the file alone cannot see that, because the other copy lives in the base image, so the test runs `nginx -t` in the same base with the same package floor the Dockerfile uses.
"""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
CONF = ROOT / ".ci/docker/web/nginx.conf"


def _node_image() -> str:
    match = re.search(r"^ARG NODE_IMAGE=(\S+)", (ROOT / "Dockerfile").read_text(), re.MULTILINE)
    assert match, "Dockerfile has no ARG NODE_IMAGE default"
    return match.group(1)


def _nginx_floor() -> str:
    match = re.search(r"apk add --no-cache '(nginx>=[^']+)'", (ROOT / "Dockerfile").read_text())
    assert match, "Dockerfile has no nginx version floor"
    return match.group(1)


def _docker_or_fail() -> None:
    if shutil.which("docker") is not None:
        return
    pytest.fail("docker is required to run nginx -t; there is no opt-out")


def test_web_nginx_conf_loads_under_alpine_nginx() -> None:
    _docker_or_fail()
    script = f"apk add --no-cache -q '{_nginx_floor()}' >/dev/null && nginx -t"
    result = subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "-v",
            f"{CONF}:/etc/nginx/http.d/default.conf:ro",
            _node_image(),
            "sh",
            "-c",
            script,
        ],
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "[emerg]" not in result.stderr


# Runs inside the image's own base: nginx with both server blocks, and a stand-in for the account server on its port that answers the request line it got.
_MCP_PROBE = """
set -e
apk add --no-cache -q '%s' openssl curl >/dev/null
mkdir -p /etc/nginx/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -keyout /etc/nginx/certs/key.pem -out /etc/nginx/certs/cert.pem 2>/dev/null
node -e 'require("http").createServer((q,s)=>s.end(q.method+" "+q.url+" "+(q.headers.authorization||""))).listen(3000,"127.0.0.1")' &
curl -s --retry 20 --retry-delay 1 --retry-connrefused -o /dev/null http://127.0.0.1:3000/
nginx
for origin in http://localhost https://localhost; do
  curl -sk -X POST -H 'authorization: Bearer b' "$origin/mcp/g/abc?x=1"; echo
  curl -sk "$origin/mcp/authorize/request?authRequest=h"; echo
done
"""


def test_the_mcp_address_the_portal_shows_reaches_the_account_server() -> None:
    """`<origin>/mcp/g/<id>` is what the portal and the docs show; the account server mounts the route under its API prefix. Before the proxy rule nginx answered 405 there (2026-12-23). Both server blocks load together, as on an install with certificates: the HTTPS block once named its session cache `SSL`, which the Alpine main nginx.conf already sizes, and nginx refused to start."""
    _docker_or_fail()
    result = subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "-v",
            f"{CONF}:/etc/nginx/http.d/default.conf:ro",
            "-v",
            f"{CONF.with_name('nginx-https.conf')}:/etc/nginx/http.d/https.conf:ro",
            _node_image(),
            "sh",
            "-c",
            _MCP_PROBE % _nginx_floor(),
        ],
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert (
        result.stdout.splitlines()
        == [
            "POST /account/api/v1/mcp/g/abc?x=1 Bearer b",
            "GET /account/api/v1/mcp/authorize/request?authRequest=h ",
        ]
        * 2
    )

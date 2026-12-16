"""The web image's nginx.conf must load under the Alpine nginx the image installs.

The weekly CI run of 2026-12-13 failed Elite's "Start Elite Services" because the file set gzip_min_length, which the Alpine main nginx.conf already sets at http level, and nginx refuses a repeated directive. Reading the file alone cannot see that, because the other copy lives in the base image, so the test runs `nginx -t` in the same base with the same package floor the Dockerfile uses.
"""

import os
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


def _docker_or_skip() -> None:
    if shutil.which("docker") is not None:
        return
    if os.environ.get("REDIACC_SKIP_NGINX_DOCKER_TEST") == "1":
        pytest.skip("REDIACC_SKIP_NGINX_DOCKER_TEST=1 opts out of nginx -t")
    pytest.fail(
        "docker is required to run nginx -t; set REDIACC_SKIP_NGINX_DOCKER_TEST=1 to opt out explicitly"
    )


def test_web_nginx_conf_loads_under_alpine_nginx() -> None:
    _docker_or_skip()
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

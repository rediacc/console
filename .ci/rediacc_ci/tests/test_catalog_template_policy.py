"""Every catalog template must deploy under renet's Docker API privilege gate.

renet's dockerpolicy (private/renet/pkg/dockerpolicy, PLAN-dockerd-api-privilege-gate) hard-denies, in both the compose validator and the per-repo Docker API proxy and even with --unsafe: binds of `/`, `/proc`, `/sys`, `/dev` (except /dev/net/tun), the host runtime tree (`/run`, `/var/run`), the protected `/etc` trees, `/root`, the renet and docker state trees and the datastore; and `privileged`, `pid: host`, `ipc: host`, `uts: host`. A template that asks for any of these fails at deploy time. The catalog lifecycle suite that would deploy it is deliberately not run by CI (.ci/rediacc_ci/catalog/lifecycle.py docstring, packages/e2e-tests/README.md "Deliberately not in CI" item 9), so this static scan is the gate: the prometheus-grafana template's node-exporter shipped `/proc`, `/sys` and `/:/host:ro` binds until 5902719a8.

The scan is line-based on purpose (stdlib only, no YAML dependency): the short-form `- source:target[:mode]` volume entry and the `key: value` service options are what these compose files use. A long-form `type: bind` / `source:` mount is checked by its `source:` line, including the first key of a list item (`- source: /proc`) and a flow mapping (`- {type: bind, source: /proc}`); a one-line `volumes: [...]` sequence is split and each item judged like a short-form entry. A source written as a variable is judged by its `${VAR:-/default}` default when it has one, passes when it is a variable renet itself provides (`RENET_VARIABLES`), and is refused otherwise, because it can expand to any path. NOT SCANNED: a flow-style `privileged`/`pid`/`ipc`/`uts` option inside a one-line mapping, YAML anchors and merge keys, and `extends`/`include` files.
"""

from __future__ import annotations

import pathlib
import re
import shlex

import pytest

from rediacc_ci import paths
from rediacc_ci.well_known import DATASTORE_PATH, ETC_DIR

TEMPLATES = paths.repo_root() / "packages" / "json" / "templates"

# Absolute host paths the gate refuses outright, with every descendant.
HARD_TREES = (
    "/proc",
    "/sys",
    "/run",
    "/var/run",
    ETC_DIR,
    "/etc/docker",
    "/etc/containerd",
    "/etc/shadow",
    "/etc/gshadow",
    "/etc/ssh",
    "/root",
    "/var/lib/rediacc",
    "/var/lib/docker",
    "/var/lib/containerd",
    DATASTORE_PATH,
)
DEV_ALLOWED = ("/dev/net/tun",)
HARD_OPTIONS = {
    "privileged": ("true", "yes"),
    "pid": ("host",),
    "ipc": ("host",),
    "uts": ("host",),
}

# A volume source is an absolute path or a `$VAR` / `${VAR}` / `${VAR:-default}` reference.
_SRC = r"""(/[^:"'\s,\]}]*|\$\{?[A-Za-z_][A-Za-z0-9_]*(?::-[^}:"'\s]*)?\}?)"""
_VOLUME_ITEM = re.compile(r"""^\s*-\s*["']?""" + _SRC + r"""(?::|["']?\s*$)""")
_SOURCE_LINE = re.compile(r"""(?:^\s*(?:-\s*)?|[{,]\s*)source:\s*["']?""" + _SRC)
_FLOW_VOLUMES = re.compile(r"""^\s*volumes:\s*\[(.*)\]\s*$""")
_FLOW_ITEM = re.compile(r"""^\s*["']?""" + _SRC + r"""(?::|["']?\s*$)""")
# Variables renet exports into the compose environment, whose value it controls (the per-repo Docker socket).
RENET_VARIABLES = ("DOCKER_SOCKET",)
_VAR = re.compile(r"""^\$\{?([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}?$""")
_OPTION_LINE = re.compile(r"""^\s*(privileged|pid|ipc|uts):\s*["']?([A-Za-z]+)""")


def _under(path: str, tree: str) -> bool:
    return path == tree or path.startswith(tree.rstrip("/") + "/")


def _judge(src: str, n: int, out: list[str]) -> None:
    """Append the refusal for one volume source, if any."""
    var = _VAR.match(src)
    if var:
        if var.group(2) and var.group(2).startswith("/"):
            src = var.group(2)
        elif var.group(1) in RENET_VARIABLES:
            return
        else:
            out.append(
                "line %d: source %s is a variable that can expand to any host path" % (n, src)
            )
            return
    src = src.rstrip("/") or "/"
    if src == "/":
        out.append("line %d: binds the host root" % n)
    elif _under(src, "/dev") and not any(_under(src, d) for d in DEV_ALLOWED):
        out.append("line %d: binds %s (only /dev/net/tun is allowed)" % (n, src))
    else:
        for tree in HARD_TREES:
            if _under(src, tree) or _under(tree, src):
                out.append("line %d: binds %s, which reaches %s" % (n, src, tree))
                break


def refusals(text: str) -> list[str]:
    """Every line of a compose file the privilege gate would hard-deny, as `line N: reason`."""
    out: list[str] = []
    for n, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith("#"):
            continue
        flow = _FLOW_VOLUMES.match(line)
        if flow:
            for item in flow.group(1).split(","):
                fm = _FLOW_ITEM.match(item)
                if fm:
                    _judge(fm.group(1), n, out)
        else:
            m = _VOLUME_ITEM.match(line) or _SOURCE_LINE.search(line)
            if m:
                _judge(m.group(1), n, out)
        o = _OPTION_LINE.match(line)
        if o and o.group(2).lower() in HARD_OPTIONS[o.group(1)]:
            out.append("line %d: %s: %s" % (n, o.group(1), o.group(2)))
    return out


def test_every_catalog_template_passes_the_privilege_gate() -> None:
    files = sorted(TEMPLATES.rglob("docker-compose.y*ml"))
    assert len(files) >= 20, "found only %d template compose files under %s" % (
        len(files),
        TEMPLATES,
    )
    bad = {
        str(f.relative_to(paths.repo_root())): r
        for f in files
        if (r := refusals(f.read_text(encoding="utf-8")))
    }
    assert not bad, "templates the privilege gate refuses:\n" + "\n".join(
        "  %s: %s" % (k, "; ".join(v)) for k, v in bad.items()
    )


def test_the_scan_catches_each_refused_shape() -> None:
    """Planted controls: each shape the gate refuses is reported, and the allowed ones are not."""
    planted = """
services:
  a:
    privileged: true
    pid: host
    volumes:
      - /proc:/host/proc:ro
      - "/sys:/host/sys:ro"
      - /:/host:ro
      - /var/run/docker.sock:/var/run/docker.sock
      - /etc:/hostetc:ro
      - /dev/sda:/dev/sda
    # privileged: true  (a comment is ignored)
  b:
    volumes:
      - ./data:/data
      - named:/var/lib/x
      - /dev/net/tun:/dev/net/tun
      - ${DOCKER_SOCKET}:/var/run/docker.sock
"""
    got = refusals(planted)
    assert len(got) == 8, got
    for needle in (
        "privileged",
        "pid: host",
        "/proc",
        "/sys",
        "host root",
        "/var/run",
        "/etc",
        "/dev/sda",
    ):
        assert any(needle in r for r in got), (needle, got)


def test_node_exporter_shape_from_before_5902719a8_is_refused() -> None:
    """The exact binds the prometheus-grafana node-exporter carried before the fix."""
    pre_fix = """
  node-exporter:
    image: prom/node-exporter:latest
    volumes:
      - /proc:/host/proc:ro
      - /sys:/host/sys:ro
      - /:/rootfs:ro
"""
    assert len(refusals(pre_fix)) == 3


def test_templates_dir_exists() -> None:
    assert pathlib.Path(TEMPLATES).is_dir()


def test_long_form_flow_and_variable_sources_are_scanned() -> None:
    """The shapes the first line-based scan skipped: `- source:` as a list item's first key, a flow mapping, a one-line `volumes: [...]`, and a variable source."""
    planted = """
services:
  a:
    volumes:
      - source: /proc
        target: /host/proc
        type: bind
      - {type: bind, source: /sys, target: /host/sys}
      - ${HOST_ROOT}:/host
      - ${HOST_PROC:-/proc}:/host/proc
  b:
    volumes: ["/:/host", "named:/x"]
  c:
    volumes:
      - ${DOCKER_SOCKET}:/var/run/docker.sock
      - ${DATA:-/srv/data}:/data
"""
    got = refusals(planted)
    assert len(got) == 5, got
    for needle in ("/proc", "/sys", "HOST_ROOT", "host root"):
        assert any(needle in r for r in got), (needle, got)
    assert not any("DOCKER_SOCKET" in r or "/srv/data" in r for r in got), got


# ---------------------------------------------------------------------------- secrets stay out of the source tree
#
# The lifecycle suite runs each Rediaccfile with the template directory as cwd. A secret, key or password file written with a relative path lands in that source tree: plausible's `./plausible-secret.txt` was left untracked and not ignored by a suite run, one staging command from a committed secret. State a Rediaccfile generates goes under `${REDIACC_WORKING_DIR}` (renet exports it in every deploy, and it is the same directory there). Line-based like the scan above. NOT SCANNED: a path built by concatenation across lines, or a file written under a name that carries no secret/key/credential/password/token word (heartbeat's ignored compose `.env`).

_SECRET_WORD = r"(?:secret|key|cred|passw|token)"
_REL_ASSIGN = re.compile(
    r"""^\s*(?:local\s+|export\s+)?([A-Za-z_]*"""
    + _SECRET_WORD
    + r"""[A-Za-z_]*)=["']?(?![/$"'~])(\S+?)["']?\s*$""",
    re.IGNORECASE,
)
_REL_REDIRECT = re.compile(
    r"""\s>>?\s*["']?(?![/$"'~&])(\S*""" + _SECRET_WORD + r"""\S*?)["']?\s*(?:$|[;&|])""",
    re.IGNORECASE,
)


def secret_path_refusals(text: str) -> list[str]:
    """Lines of a Rediaccfile that write a secret-named file with a path relative to the template directory."""
    out: list[str] = []
    for n, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith("#"):
            continue
        m = _REL_ASSIGN.match(line)
        if m and re.search(r"[./]", m.group(2)):
            out.append(
                "line %d: %s=%s is relative to the template directory" % (n, m.group(1), m.group(2))
            )
            continue
        m = _REL_REDIRECT.search(line)
        if m:
            out.append("line %d: writes %s relative to the template directory" % (n, m.group(1)))
    return out


def test_no_rediaccfile_writes_a_secret_into_its_own_directory() -> None:
    files = sorted(TEMPLATES.rglob("Rediaccfile"))
    assert len(files) >= 20, "found only %d Rediaccfiles under %s" % (len(files), TEMPLATES)
    bad = {
        str(f.relative_to(paths.repo_root())): r
        for f in files
        if (r := secret_path_refusals(f.read_text(encoding="utf-8")))
    }
    assert not bad, (
        "Rediaccfiles writing a secret into the template directory (use ${REDIACC_WORKING_DIR}/...):\n"
        + "\n".join("  %s: %s" % (k, "; ".join(v)) for k, v in bad.items())
    )


def test_the_secret_scan_catches_the_plausible_shape_and_passes_the_fix() -> None:
    """Planted controls: the shape that shipped is refused, the corrected one is not."""
    before = (
        'up() {\n  local secret_file="./plausible-secret.txt"\n  echo "K=1" > "$secret_file"\n}\n'
    )
    assert secret_path_refusals(before), "the pre-fix plausible shape must be refused"
    assert secret_path_refusals('local key_file="n8n-data/encryption-key.txt"\n')
    assert secret_path_refusals('echo "x" > ./admin-credentials.txt\n')
    after = 'local secret_file="${REDIACC_WORKING_DIR:?not set}/plausible-secret.txt"\n'
    assert not secret_path_refusals(after)
    assert not secret_path_refusals('local key_file="/mnt/state/key.txt"\n# key_file="./x.txt"\n')
    assert not secret_path_refusals("cat > .env <<EOF\nPGPASSWORD=1\nEOF\n")


# ---------------------------------------------------------------------------- no host-side owner change hidden in up()
#
# `up()` runs as the unprivileged universal user, so a host-side `chown`, `chgrp`, `setfacl` or `install -o/-g` to a container uid fails with EPERM, and an `|| true` hides it: a fresh deployment then gets folders the app cannot write to. The owner change belongs in a one-shot container (`renet compose -- run --rm --user 0 --entrypoint chown ...` or `docker run --rm`), and a `chmod` stays host-side only when it cannot fail unseen: the same `2>/dev/null || true` wrapper on a `chmod` hides the same EPERM once a container has taken over the directory. Line-based. It catches a slip in our own templates, and is no wall against somebody who hides a change. NOT SCANNED: a command split across a continuation line, a name held in a variable, `eval`, a substitution inside a script of several lines, and helper scripts a Rediaccfile calls (cloud-switch's tunnel.sh).

_OWNER_CMD = re.compile(
    r"""(?:^|[;&|(]|\bsudo\s)\s*(?:chown|chgrp|setfacl)\b|\binstall\b[^\n#]*\s-[a-zA-Z]*[og]\b"""
)
_CONTAINER_RUN = re.compile(r"""\b(?:docker|compose)\b[^\n]*\brun\b|\bdocker\s+exec\b""")
_HIDDEN_CHMOD = re.compile(r"""^\s*(?:sudo\s+)?chmod\b[^\n#]*\|\|\s*true\b""")


def _closed(command: str) -> bool:
    try:
        shlex.split(command, comments=True)  # a quote in a comment opens nothing
    except ValueError:
        return False
    return True


def container_script_end(lines: list[str], start: int) -> tuple[int, int]:
    """Where the quoted script closes that the container run on line `start` opens: the index of the line, and the column behind the quote. `(start, 0)` when the command ends on its own line, or when nothing closes the quote, so a stray apostrophe hides no line after it."""
    command = lines[start]
    for end in range(start + 1, len(lines)):
        if _closed(command):
            break
        for column, char in enumerate(lines[end], 1):
            if char in "'\"" and _closed(command + "\n" + lines[end][:column]):
                return end, column
        command += "\n" + lines[end]
    return start, 0


_QUOTED = re.compile(r"""'[^']*'?|"(?:\\.|[^"\\])*"?""")
_SINGLE_QUOTED = re.compile(r"""("(?:\\.|[^"\\])*"?)|'[^']*'?""")
_SEPARATOR = re.compile(r"[;&|]+")
_SUBSTITUTION = re.compile(r"\$\(|`")


def changes_owner_on_host(line: str) -> bool:
    """Whether a command of the line changes ownership on the host. The line is cut at its separators outside of quotes and at each command substitution, which runs on the host in double quotes and as an argument of a container run too; its comment says nothing. Only a container run that stands before the owner change in the same command takes it along."""
    plain = _QUOTED.sub(lambda m: "_" * len(m.group()), line)
    end = re.search(r"(?:^|\s)#", plain)
    stop = end.start() if end else len(line)
    unquoted = _SINGLE_QUOTED.sub(lambda m: m.group(1) or "_" * len(m.group()), line)
    breaks = [*_SEPARATOR.finditer(plain, 0, stop), *_SUBSTITUTION.finditer(unquoted, 0, stop)]
    cuts = [0, *(at for span in sorted(m.span() for m in breaks) for at in span), stop]
    for a, b in zip(cuts[::2], cuts[1::2], strict=True):
        change, run = _OWNER_CMD.search(line[a:b]), _CONTAINER_RUN.search(line[a:b])
        if change and not (run and run.start() < change.start()):
            return True
    return False


def host_owner_refusals(text: str) -> list[str]:
    """Lines of a Rediaccfile that change ownership on the host, or hide a failing chmod. A quoted script that a container run takes runs in the container; what stands behind its closing quote runs on the host again."""
    out: list[str] = []
    lines = text.splitlines()
    inside, column = -1, 0
    for n, whole in enumerate(lines, 1):
        if n - 1 < inside:
            continue
        line = whole[column:] if n - 1 == inside else whole
        if line.lstrip().startswith("#"):
            continue
        if n - 1 != inside and _CONTAINER_RUN.search(line):
            inside, column = container_script_end(lines, n - 1)
        if changes_owner_on_host(line):
            out.append("line %d: host-side owner change (run it in a one-shot container)" % n)
        elif _HIDDEN_CHMOD.match(line):
            out.append("line %d: chmod hides its failure behind `|| true`" % n)
    return out


def test_no_rediaccfile_hides_a_host_side_owner_change() -> None:
    files = sorted(TEMPLATES.rglob("Rediaccfile")) + sorted(
        (paths.repo_root() / "packages" / "cli" / "templates").rglob("Rediaccfile")
    )
    assert len(files) >= 20, "found only %d Rediaccfiles" % len(files)
    bad = {
        str(f.relative_to(paths.repo_root())): r
        for f in files
        if (r := host_owner_refusals(f.read_text(encoding="utf-8")))
    }
    assert not bad, (
        "Rediaccfiles changing ownership on the host or hiding a chmod failure:\n"
        + "\n".join("  %s: %s" % (k, "; ".join(v)) for k, v in bad.items())
    )


_SCRIPT = (
    "  renet compose -- run --rm --user 0 --entrypoint sh rustfs \\\n"
    "    -c '[ -e /data/x ] && exit\n"
    "      chown 10001:10001 /data"
)


def test_the_owner_scan_catches_each_hidden_shape_and_passes_the_fixes() -> None:
    """Planted controls: the shapes that fail with EPERM unseen are refused, the container forms are not."""
    for bad in (
        "  chown -R 8983:8983 ./data 2>/dev/null || true\n",
        "  sudo chown 1000:1000 ./data\n",
        "  mkdir -p d && chown 999 d\n",
        "  setfacl -m u:999:rwx ./data\n",
        "  install -d -o 999 ./data\n",
        "  chmod 755 ./data 2>/dev/null || true\n",
    ):
        assert host_owner_refusals(bad), bad
    for ok in (
        "  renet compose -- run --rm --no-deps --user 0 --entrypoint chown solr -R 8983:8983 /var/solr || return 1\n",
        "  docker run --rm --network none -v ./data:./data img chown -R 999 ./data\n",
        '  chmod 600 "$key_file"\n',
        "  chmod 755 ./data\n",
        "  # chown -R 1:1 x || true\n",
        "  mkdir -p -m 755 ./data\n",
        _SCRIPT + "'\n",
        _SCRIPT.replace("'", '"') + '"\n',
        "  docker run --rm img sh -c 'cd /data && chown 1:1 .; chown 1:1 x' || return 1\n",
        '  docker run --rm -u "$(id -u)" img chown -R 1:1 /data\n',
        "  docker run --rm img sh -c 'chown $(id -u) /data; x=$(chown 1 y)'\n",
    ):
        assert not host_owner_refusals(ok), ok
    # Behind the closing quote the host is at work again, on the same line and on the next ones.
    for bad in (
        _SCRIPT + "' && chown 1:1 ./data\n",
        _SCRIPT + "' && chown '1:1' ./data\n",
        _SCRIPT + "'\n  chown 1:1 ./data\n",
        "  docker run --rm img sh -c 'true' && chown 1:1 ./data\n",
        "  docker run --rm img true || chown 1:1 ./data\n",
        "  chown 1:1 ./data # docker run\n",
        "  chown 1:1 $(docker run --rm img ls)\n",
        "  docker run --rm img true $(chown 1:1 ./data)\n",
        '  docker run --rm img echo "$(chown 1:1 ./data)"\n',
        "  docker run --rm img true `chown 1:1 ./data`\n",
        "  docker run --rm img true # it's\n  chown 1:1 ./data\n  echo 'x'\n",
        _SCRIPT + "\n}\n",
        _SCRIPT.replace("renet compose -- run", "sudo env") + "'\n",
        "  docker run --rm img echo it's\n  chown 1:1 ./data\n",
        "  docker run --rm img true\n  echo 'a\n  chown 1:1 ./data'\n",
    ):
        assert host_owner_refusals(bad), bad


# A Rediaccfile's `up()` often hands off to a helper beside it (`./tunnel.sh up`), and that helper runs as the same unprivileged user: `sudo` is not available there, so each `sudo` line fails and the helper's `&&` chain stops silently. The helper is scanned for `sudo` and the same host-side owner change as the Rediaccfile itself.

_SUDO = re.compile(r"""(?:^|[;&|(]|\|\|)\s*sudo\b""")


def helper_refusals(text: str) -> list[str]:
    """Lines of a helper script that call sudo or change ownership on the host."""
    out = host_owner_refusals(text)
    for n, line in enumerate(text.splitlines(), 1):
        if not line.lstrip().startswith("#") and _SUDO.search(line):
            out.append("line %d: sudo is not available to the unprivileged up()" % n)
    return out


def _called_helpers(rediaccfile: pathlib.Path) -> list[pathlib.Path]:
    text = rediaccfile.read_text(encoding="utf-8")
    return [
        s
        for s in sorted(rediaccfile.parent.glob("*.sh"))
        if re.search(r"""(?:\./|\b)""" + re.escape(s.name) + r"\b", text)
    ]


def test_no_called_helper_script_needs_sudo_or_a_host_side_chown() -> None:
    roots = [TEMPLATES, paths.repo_root() / "packages" / "cli" / "templates"]
    helpers = [
        h for root in roots for rf in sorted(root.rglob("Rediaccfile")) for h in _called_helpers(rf)
    ]
    assert any(h.name == "tunnel.sh" for h in helpers), "the helper scan found no tunnel.sh"
    bad = {
        str(h.relative_to(paths.repo_root())): r
        for h in helpers
        if (r := helper_refusals(h.read_text(encoding="utf-8")))
    }
    assert not bad, "helper scripts needing sudo or a host-side chown:\n" + "\n".join(
        "  %s: %s" % (k, "; ".join(v)) for k, v in bad.items()
    )


def test_the_helper_scan_catches_the_tunnel_shapes() -> None:
    for bad in (
        "  sudo rm -rf $DIR && \\\n",
        '  cat <<EOF | sudo tee "$f" > /dev/null\n',
        '  sudo chown --reference="$(find $D -type f | head -n 1)" $D\n',
        "  a && sudo rm $f\n",
    ):
        assert helper_refusals(bad), bad
    assert not helper_refusals('  rm -f $f\n  # sudo rm x\n  cat > "$f"\n  echo pseudo\n')


# ---------------------------------------------------------------------------- the health check of our own web image
#
# The image of the server (Dockerfile, stage web) has wget and no curl, and its nginx listens on IPv4 alone, while "localhost" leads to ::1 in it. A health check with either mistake never passes, and then `repo up` of an own server fails although the server answers.

_WEB_HEALTH = (
    "Dockerfile",
    ".ci/docker/service/docker-compose.yml",
    "packages/cli/templates/elite/docker-compose.yml",
    # A submodule, which some jobs do not check out.
    *(
        name
        for name in ("private/elite/docker-compose.yml",)
        if (paths.repo_root() / name).is_file()
    ),
)


def web_health_refusals(text: str) -> list[str]:
    """The health checks of a file that ask /health of the web server with curl or under a name."""
    # The other services of these files have a port of their own, and their images have curl.
    asked = [x for x in text.splitlines() if re.search(r"https?://[^/:]+/health\b", x)]
    return [x.strip() for x in asked if "curl" in x or "//127.0.0.1/" not in x]


@pytest.mark.parametrize("name", _WEB_HEALTH)
def test_the_web_server_is_asked_as_its_image_can_answer(name: str) -> None:
    text = (paths.repo_root() / name).read_text(encoding="utf-8")
    assert "//127.0.0.1/health" in text, "%s has no health check of the web server any more" % name
    assert not web_health_refusals(text)


def test_the_web_health_scan_catches_both_mistakes() -> None:
    assert web_health_refusals('  test: ["CMD", "curl", "-f", "http://127.0.0.1/health"]\n')
    assert web_health_refusals('  test: ["CMD", "wget", "-q", "http://localhost/health"]\n')
    assert not web_health_refusals('  test: ["CMD", "wget", "-q", "http://127.0.0.1/health"]\n')

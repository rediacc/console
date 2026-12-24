"""Run the bash original and the Python port, and compare the bytes.

WHY THIS FILE EXISTS. Every module in `rediacc_ci` replaces something that is already running in this tree, and "the port looks right" is not evidence. The acceptance rule for the whole workstream is that a port is proven EQUIVALENT to the thing it replaces, in the shape `.ci/scripts/quality/check-python-lint.sh` already uses for its own control: build a specimen, run both
implementations over it, and compare. This module is the plumbing that makes that cheap enough to do for every case rather than for one.

THREE THINGS IT GETS RIGHT THAT AN INLINE `subprocess.run` DOES NOT.

  1. STDOUT AND STDERR ARE NEVER MERGED. `2>&1` is the default reflex and it
     destroys exactly the defect these tests exist to catch. The 2026-09-06
     emit-advisory incident was a STREAM SWAP -- log_info moved from stderr to
     stdout -- and the emit-advisory gate test said so in as many words, at
     `.ci/scripts/test/gates/test-emit-advisory.sh:100-102` before W7 P5 retired
     that twin and `.ci/rediacc_ci/tests/gates/test_gate_emit_advisory.py` took
     the cases over: "The cases below capture stdout and stderr into
     SEPARATE files on purpose. The defect is a stream swap; the `2>&1` used by
     every case above merges the two streams back together and would hide it
     completely." Every function here returns the two separately, and there is
     no option to combine them.

  2. A REAL TTY IS AVAILABLE. Colour is decided by `isatty`, so a differential
     that only ever runs off a tty proves the boring half. `bash_streams(...,
     tty="stderr")` puts a pseudo-terminal on the stream under test, which is
     the only way to exercise the branch a developer actually sees.

  3. THE ENVIRONMENT IS EXPLICIT. `env=` REPLACES rather than extends, with a
     small documented base, because a differential that inherits the caller's
     environment passes or fails depending on whether the developer running it
     happens to export CI or NO_COLOR. Inheriting is how a test becomes green
     on one machine and red on another for reasons nobody can see.

WHAT A PTY DOES TO THE BYTES, since it is the part that surprises people. A tty in its default mode has ONLCR set, so every `\\n` the child writes arrives at the master as `\\r\\n`. That is the terminal discipline, not the program's output, so `read_pty` strips the carriage returns. Without that every tty-mode comparison fails on invisible bytes and the natural "fix" is to compare
stripped strings, which would also stop the comparison seeing a real trailing-whitespace change.
"""

import base64
import grp
import importlib.util
import json
import os
import pathlib
import pty
import pwd
import re
import selectors
import subprocess
from typing import TypedDict

from rediacc_ci import paths, runtmp
from rediacc_ci.core import bash_dialect


def _child_tmpdir() -> str:
    r"""A TMPDIR for every child this module's environments start: `<run dir>/tmp`, one per test process.

    WHY. Without it a child's `mktemp` wrote to /tmp itself, and a twin that leaves its `mktemp` files behind (a call log, a fetch log, a staged index) left them there for good: 4,948 `tmp.XXXXXXXXXX` files had accumulated by 2026-09-24. The run dir is removed at exit and swept by the next run when this one was killed first (`rediacc_ci.runtmp`).

    WHY THE `/tmp` LEAF. Several differentials mask the random `mktemp` suffix with a regex written against its shape, `/tmp/tmp\.[A-Za-z0-9]{10}`. Ending the directory in `/tmp` keeps that shape as the path's tail, and the prefix before it is the same on both sides of a comparison because both run in this process.
    """
    leaf = os.path.join(runtmp.run_dir("difftest-"), "tmp")
    os.mkdir(leaf)
    return leaf


class RunKwargs(TypedDict):
    """The keyword arguments the proxy suites forward verbatim to `subprocess.run`: typed field by field so the call resolves an overload instead of seeing `dict[str, object]`."""

    env: dict[str, str]
    cwd: str
    capture_output: bool
    text: bool


def without_rm_guard(path: str) -> str:
    """`path` without the agent shell's `~/.claude/rm-guard/<hash>` entries.

    Used for `BASE_ENV` and by the conftest for `os.environ`, so the two hold ONE value. The goldens fold `BASE_ENV["PATH"]` to `<PATH>`; while only `os.environ` was stripped, a case that built its PATH from `os.environ` did not contain the value to fold, and in an agent's shell no recorded key matched (36 tests of dispatch-release and 11 of ci-env, 2026-12-23).
    """
    return os.pathsep.join(d for d in path.split(os.pathsep) if "/.claude/rm-guard/" not in d + "/")


# The environment every differential starts from. Deliberately tiny.
#
# PATH is needed (bash resolves `git`, `timeout`, `sleep` through it). HOME is
# needed because git refuses some operations without one. LC_ALL=C pins message
# text and, more importantly, sort order: `git ls-files` output compared against a Python sort diverges under a locale with different collation, which is a difference in the TEST rather than in the thing under test.
BASE_ENV = {
    "PATH": without_rm_guard(os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin")),
    "HOME": os.environ.get("HOME", "/tmp"),
    "LC_ALL": "C",
    "LANG": "C",
    "TMPDIR": _child_tmpdir(),
}

# How long any single differential child may run. A hung bash in a test suite is indistinguishable from a slow one until CI's own job timeout fires 15 minutes later, having reported nothing.
DEFAULT_TIMEOUT = 60


def repo() -> str:
    """The repository root as a string, for `cwd=`."""
    return str(paths.repo_root())


def env_for(**overrides: str | None) -> dict[str, str]:
    """BASE_ENV plus overrides. A value of None REMOVES the key.

    The removal case is the interesting one: several conditions in this repo are
    `[ -z "${NO_COLOR:-}" ]` or `[ "${CI:-}" != "true" ]`, which distinguish
    unset from empty-string in ways `env["X"] = ""` cannot express.
    """
    out = dict(BASE_ENV)
    for key, value in overrides.items():
        if value is None:
            out.pop(key, None)
        else:
            out[key] = value
    return out


def read_pty(master_fd: int, proc: subprocess.Popen, timeout: float) -> bytes:
    """Drain a pty master until the child exits and the buffer is empty.

    THE EIO IS NORMAL, NOT AN ERROR. When the last slave descriptor closes, Linux reports EIO to a reader of the master rather than a clean EOF. Treating that as a failure is the classic pty bug; treating it as end-of-stream is correct.

    A selector rather than a blocking read because the child may exit having written nothing, and a blocking read on a master whose slave this process still holds open would never return.
    """
    chunks: list[bytes] = []
    sel = selectors.DefaultSelector()
    sel.register(master_fd, selectors.EVENT_READ)
    deadline_hits = 0
    try:
        while True:
            events = sel.select(timeout=0.25)
            if events:
                try:
                    data = os.read(master_fd, 65536)
                except OSError:
                    break  # EIO: every slave is closed, so this is the end
                if not data:
                    break
                chunks.append(data)
                continue
            if proc.poll() is not None:
                # The child is gone and nothing is pending. One more short pass catches bytes written between the poll and the select.
                deadline_hits += 1
                if deadline_hits >= 2:
                    break
            else:
                deadline_hits += 1
                if deadline_hits * 0.25 > timeout:
                    break
    finally:
        sel.close()
    # ONLCR: the line discipline turns every \n into \r\n on the way out. That is the terminal's doing, not the program's, so it is undone here rather than by every caller comparing stripped strings.
    return b"".join(chunks).replace(b"\r\n", b"\n")


def bash_streams(
    script: str,
    *,
    env: dict[str, str] | None = None,
    cwd: str | None = None,
    tty: str | None = None,
    timeout: float = DEFAULT_TIMEOUT,
) -> tuple[int, str, str]:
    """Run `script` under bash. Returns (returncode, stdout, stderr), separately.

    `tty` is None, "stdout" or "stderr": the named stream gets a pseudo-terminal and the other gets a pipe. Only one at a time, on purpose -- the whole point of most of these cases is that one stream is a terminal and the other is not, which is precisely the asymmetry the 11-file `[ -t 1 ]`-then-write-to-stderr variant gets wrong.

    `bash`, not `sh`: every script here is `#!/bin/bash` and uses `[[`.
    """
    environ = BASE_ENV if env is None else env
    workdir = repo() if cwd is None else cwd

    if tty is None:
        proc = subprocess.run(
            ["bash", "-c", script],
            capture_output=True,
            text=True,
            check=False,
            cwd=workdir,
            env=environ,
            timeout=timeout,
        )
        return proc.returncode, proc.stdout, proc.stderr

    if tty not in ("stdout", "stderr"):
        raise ValueError("tty must be None, 'stdout' or 'stderr' (got %r)" % tty)

    master_fd, slave_fd = pty.openpty()
    other = subprocess.PIPE
    kwargs = (
        {"stdout": slave_fd, "stderr": other}
        if tty == "stdout"
        else {
            "stdout": other,
            "stderr": slave_fd,
        }
    )
    proc = subprocess.Popen(
        ["bash", "-c", script],
        cwd=workdir,
        env=environ,
        text=False,
        **kwargs,
    )
    # CLOSED IN THE PARENT IMMEDIATELY. While this process holds the slave open, the master never sees EOF and read_pty would spin until its timeout on every single case -- turning a fast suite into a slow one for a reason that looks like flakiness.
    os.close(slave_fd)
    try:
        tty_text = read_pty(master_fd, proc, timeout).decode("utf-8", "replace")
        pipe_bytes = b""
        pipe = proc.stdout if tty == "stderr" else proc.stderr
        if pipe is not None:
            pipe_bytes = pipe.read()
            pipe.close()
        proc.wait(timeout=timeout)
    finally:
        os.close(master_fd)
    pipe_text = pipe_bytes.decode("utf-8", "replace")
    if tty == "stdout":
        return proc.returncode, tty_text, pipe_text
    return proc.returncode, pipe_text, tty_text


def escape_bytes(text: str) -> int:
    """How many ESC bytes are in `text`.

    The single number that answers "did colour leak into this stream", which is the assertion `test_gate_emit_advisory.py` carries, and `test-emit-advisory.sh:172` made before that twin's W7 P5 retirement, with `tr -cd '\\033' | wc -c`. Counted rather than pattern-matched so a NEW escape sequence nobody anticipated still trips it.
    """
    return text.count("\033")


# `<cache>/shfmt-3.13.1/shfmt.1R2NkECK` -> `.../shfmt.<tmp>`, and the same for shellcheck's `sc.XXXXXXXX` and actionlint's `al.XXXXXXXX` staging directories.
#
# BOTH toolchain download helpers give every process its OWN temp name, because the single fixed path they shared before was a data-corruption race between concurrent acquirers (the reasoning is at `.ci/scripts/lib/toolchain.sh`, in `_toolchain_download_shfmt`). The randomness IS the fix, so it is the one token a twin/port differential must not demand equality of -- `mktemp` and
# `tempfile` draw from different alphabets and always will. Masking it leaves every observable claim intact: the flags, the URL, the order, and the fact that a temp path is used at all.
#
# Shared rather than copied into each differential, because the first version of this lived in the shfmt module alone and the shellcheck module failed the same way twenty minutes later.
_TOOLCHAIN_TMP_RE = re.compile(r"(/(?:shfmt|sc|al))\.[A-Za-z0-9_]{8}\b")


def mask_toolchain_tmp(text: str) -> str:
    """Replace per-process toolchain temp names with a stable `<tmp>`."""
    return _TOOLCHAIN_TMP_RE.sub(r"\1.<tmp>", text)


# --------------------------------------------------------------------------- Goldens: the bash side, frozen ---------------------------------------------------------------------------
#
# PLAN-retire-bash-oracles B3. A differential proves a port MATCHES its bash twin, which keeps the twin on disk forever. `twin_streams` is the seam that lets the twin go: it answers exactly what `bash_streams` answered for the twin's command, but out of a frozen golden, so a test written against `old, new = twin..., port...` keeps comparing the port against the bash
# behaviour after the bash file is deleted.
#
# THE FORMAT IS THE HOOKS' FORMAT, NOT A LOOK-ALIKE. `.claude/rediacc_hooks/tests/goldenio.py` (A1, commit b9714c304) owns the JSONL framing: a `_header` line, a `_silent` key list, then one `rc`/`out`/`err` record per non-silent key, with `intentional: "<reason>"` on a record a Rule-T change moved. It is loaded here BY PATH rather than copied, so there is one writer, one reader and
# one `diff_and_mark` for both trees; `.ci` cannot import it by name because pytest only puts `.claude` on sys.path once a hook test has been collected, which a `.ci`-only run never does.
#
# THE ONE THING ADDED FOR `.ci` IS THE HEADER'S `twin_blob`: the git blob sha of the bash file the answers were recorded from (`git hash-object`), which is what the 2026-09-21 ruling asks a retired twin's golden to carry. The bash text stays recoverable with `git cat-file -p <twin_blob>` after the file is gone.
#
# THREE MODES, chosen by `REDIACC_CI_REGOLDEN` (only `regolden.py` sets it):
#   unset   COMPARE. The answer comes from the golden; a key the golden lacks FAILS, naming the verb that records it. The twin file is never read, so deleting it changes nothing.
#   bash    RECORD FROM THE TWIN. Runs bash exactly as before and keeps the answer. Only possible while the `.sh` still exists: this is the freeze.
#   port    RECORD FROM THE PORT. For a Rule-T change after the twin is gone. Needs the call site to pass `port=`; every record whose value moved is stamped `intentional: <reason>`.


def _load_goldenio():
    path = paths.repo_root() / ".claude" / "rediacc_hooks" / "tests" / "goldenio.py"
    spec = importlib.util.spec_from_file_location("rediacc_ci_tests_goldenio", path)
    if spec is None or spec.loader is None:
        raise RuntimeError("%s is missing: the shared golden format has no reader" % path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


goldenio = _load_goldenio()

GOLDEN_DIR = paths.repo_root() / ".ci" / "rediacc_ci" / "tests" / "goldens" / "twins"
REGOLDEN_ENV = "REDIACC_CI_REGOLDEN"
# The stems a regolden run is recording, comma-separated. A module that touches the named twin may touch OTHER twins too (initialize's differential also drives the pointer-bump detector), and those must keep answering from their goldens: re-recording a twin nobody asked about, or failing because its `.sh` is already gone, is not this run's business.
ONLY_ENV = "REDIACC_CI_REGOLDEN_ONLY"
REGOLDEN_VERB = "PYTHONPATH=.ci python3 -m rediacc_ci.tests.regolden"

Answer = tuple[int, str, str]

# Recording state for one regolden process: {stem: {key: (rc, out, err)}} and {stem: twin path}. Empty in every ordinary run.
RECORDED: dict[str, dict[str, Answer]] = {}
RECORDED_TWINS: dict[str, str] = {}
_LOADED: dict[str, tuple[dict, set[str], dict[str, dict]]] = {}
_OCCURRENCE: dict[tuple[str, str], int] = {}


def regolden_mode(twin: str | None = None) -> str | None:
    """None (compare), "bash" or "port". Anything else is refused rather than read as compare. With `twin`, a run recording other stems answers None for this one."""
    mode = os.environ.get(REGOLDEN_ENV) or None
    if mode not in (None, "bash", "port"):
        raise RuntimeError("%s=%r: expected 'bash' or 'port'" % (REGOLDEN_ENV, mode))
    only = os.environ.get(ONLY_ENV)
    if mode is not None and twin is not None and only and golden_stem(twin) not in only.split(","):
        return None
    return mode


def golden_stem(twin: str) -> str:
    """`.ci/scripts/ci/assert-job-succeeded.sh` -> `ci.assert-job-succeeded`. The directory is kept because two twins share a basename (`build/build-renet.sh`, `infra/build-renet.sh`)."""
    rel = str(twin).replace("\\", "/")
    root = str(paths.repo_root()).rstrip("/") + "/"
    rel = rel.removeprefix(root).removeprefix(".ci/scripts/").removeprefix(".ci/")
    return rel.removesuffix(".sh").replace("/", ".")


def golden_file(twin: str) -> pathlib.Path:
    return GOLDEN_DIR / ("%s.jsonl" % golden_stem(twin))


def _folds(work: tuple[str, ...]) -> list[tuple[str, str]]:
    """(literal, token) pairs, LONGEST literal first so a tmp root inside the checkout or under HOME wins over its prefix.

    Each token names something that differs between the recording machine and every later one: the caller's scratch roots, this process's run dir, the checkout, HOME and the inherited PATH. Nothing else is folded, so a real change in a message still shows.
    """
    pairs = [(str(w), "<WORK%d>" % i) for i, w in enumerate(work) if str(w)]
    run = os.path.dirname(BASE_ENV["TMPDIR"])
    pairs += [
        (run, "<RUN>"),
        (str(paths.repo_root()), "<REPO>"),
        (BASE_ENV["PATH"], "<PATH>"),
    ]
    # Not when HOME is `/` or `/tmp` (an unset HOME falls back to the latter): folding a root every scratch path lives under would fold all of them.
    if BASE_ENV["HOME"] not in ("/", "/tmp"):
        pairs.append((BASE_ENV["HOME"], "<HOME>"))
    return sorted(pairs, key=lambda p: len(p[0]), reverse=True)


def fold(text: str, work: tuple[str, ...] = ()) -> str:
    for literal, token in _folds(work):
        text = text.replace(literal, token)
    return text


def unfold(text: str, work: tuple[str, ...] = ()) -> str:
    """The inverse of `fold` for THIS run: a golden recorded elsewhere reads back with this machine's paths in it, so the call site compares raw text exactly as it did when bash answered live."""
    for literal, token in sorted(_folds(work), key=lambda p: len(p[1]), reverse=True):
        text = text.replace(token, literal)
    return text


# --------------------------------------------------------------------------- Host variance: what the RECORDING host baked into an answer ---------------------------------------------------------------------------
#
# `fold` handles paths. A golden also carries bytes that are a property of the host that recorded it rather than of the twin, and on 2026-10-01 those made PR #591's CI (ubuntu-24.04, user `runner`, bash 5.2) fail goldens recorded here (user `developer`, bash 5.3). Each rule below names one such variance. At RECORD time `host_fold` replaces the recorder's spelling with a token; at COMPARE time `host_unfold`
# replaces the token with THIS host's spelling, so the call site still compares raw text against what the twin would have printed here. That is stricter than masking both sides: the port must produce this host's spelling exactly, and every byte outside the token is compared verbatim.
#
# THE RULES, and nothing else is folded:
#
#   ls -l OWNER/GROUP  An `ls -l` line names the file's owner and group, which is whoever ran the suite (`developer` here, `runner` on GitHub, a bare uid in a container with no passwd entry). Folded only in the two owner/group columns of a line shaped like `ls -l` output, and only when the value IS this process's user or group: a file owned by anyone else (`root`) stays literal and still fails.
#   bash arithmetic    bash 5.3 says `arithmetic syntax error` where 5.2 says `syntax error` (`rediacc_ci.core.bash_dialect`); ports ask the running bash, so the twin's recorded clause must too. Anchored on the three continuations bash prints after it, as `frozen.mask_arith_dialect` is, so a `syntax error near unexpected token` is left alone.
#   bash integer       bash 5.3 says `integer expected` where 5.2 says `integer expression expected`, after `[: <value>: `. Same module, same reasoning; no golden carries it on 2026-10-01, and the rule exists so the first one recorded on a 5.3 host does not repeat the arithmetic failure on CI.
#
# NOT A RULE, BECAUSE THE FIXTURE WAS THE SOURCE: `cp`'s `/usr/bin/cp: cannot stat` (a test wrapper exec'd the real binary by absolute path; the wrapper now passes `exec -a <name>`, see `test_build_build_pages.RECORDER`) and the Python traceback of a fake killed by EPIPE (`test_private_concurrent_fork_isolation_test.FAKE_CANNED` now takes SIGPIPE's default, as a C tool would). Fixing the
# fixture removed the variance; folding it would have hidden it.

LS_LONG_RE = re.compile(
    r"^(?P<lead>[-bcdlpsD][-rwxsStTl]{9}[.+@]?[ \t]+\d+[ \t]+)"
    r"(?P<owner>\S+)(?P<gap>[ \t]+)(?P<group>\S+)(?=[ \t]+\d)",
    re.MULTILINE,
)
_ARITH_RE = re.compile(
    r"(?:arithmetic )?syntax error(?= in expression|: operand expected|: invalid arithmetic operator)"
)
_INTEGER_RE = re.compile(r"(?<=: )integer (?:expression )?expected")
USER_MARK = "<USER>"
GROUP_MARK = "<GROUP>"
ARITH_MARK = "<BASH:arith-syntax-error>"
INTEGER_MARK = "<BASH:integer-expected>"


def host_identity() -> tuple[str, str]:
    """What `ls -l` prints for a file this process created: the effective user's and group's NAMES, or the bare ids when the passwd/group database has no entry (a container run as `-u 1001:1001`)."""

    uid, gid = os.geteuid(), os.getegid()
    try:
        user = pwd.getpwuid(uid).pw_name
    except KeyError:
        user = str(uid)
    try:
        group = grp.getgrgid(gid).gr_name
    except KeyError:
        group = str(gid)
    return user, group


def host_fold(text: str, identity: tuple[str, str] | None = None) -> str:
    """Record time: the recording host's spellings become tokens. `identity` is (user, group), defaulting to this process's."""
    user, group = identity or host_identity()

    def owner_group(m: re.Match[str]) -> str:
        owner = USER_MARK if m["owner"] == user else m["owner"]
        grp_name = GROUP_MARK if m["group"] == group else m["group"]
        return m["lead"] + owner + m["gap"] + grp_name

    text = LS_LONG_RE.sub(owner_group, text)
    text = _ARITH_RE.sub(ARITH_MARK, text)
    return _INTEGER_RE.sub(INTEGER_MARK, text)


def host_unfold(
    text: str,
    identity: tuple[str, str] | None = None,
    dialect: tuple[str, str] | None = None,
) -> str:
    """Compare time: each token becomes THIS host's spelling. `dialect` is (arith clause, integer phrase), defaulting to what the bash on PATH prints (one bash probe, paid only when a golden is read)."""
    user, group = identity or host_identity()
    if dialect is None:
        dialect = (bash_dialect.arith_syntax_error(), bash_dialect.integer_expected())
    for token, value in (
        (USER_MARK, user),
        (GROUP_MARK, group),
        (ARITH_MARK, dialect[0]),
        (INTEGER_MARK, dialect[1]),
    ):
        text = text.replace(token, value)
    return text


# --------------------------------------------------------------------------- Pin variance: a toolchain pin the twin printed ---------------------------------------------------------------------------
#
# Some twins print a pinned version they read from `.ci/config/constants.sh` (`ensure-nfpm: fetching nfpm 2.49.0 for x86_64`). Frozen literally, every pin bump turns the golden red although nothing about the twin changed: the 2.48.0 to 2.49.0 nfpm bump (08f98901) broke eight cases and needed a hand edit of two goldens (49e18888), since these call sites cannot re-record.
# `PIN_TOKENS` names, per golden stem, the pins its answers print. At RECORD time `pin_fold` replaces the CURRENT value of each with `<PIN:NAME>`; at COMPARE time `pin_unfold` writes the current value back. Only the listed stems are touched, and only a whole version (never the inside of `12.49.0` or `2.49.0.1`), so a golden that happens to hold the same digits is never rewritten.

PIN_TOKENS: dict[str, tuple[str, ...]] = {
    "build.ensure-nfpm": ("NFPM_VERSION",),
    "test.proxies.proxy-ensure-nfpm": ("NFPM_VERSION",),
}
CONSTANTS_SH = paths.repo_root() / ".ci" / "config" / "constants.sh"


def pin_token(name: str) -> str:
    return "<PIN:%s>" % name


def pin_values(names: tuple[str, ...], constants: pathlib.Path | None = None) -> dict[str, str]:
    """`{name: value}` from the `readonly NAME="value"` lines of `constants` (the repo's `constants.sh` by default). A listed pin that is missing is an error, never an empty fold."""
    text = (constants or CONSTANTS_SH).read_text(encoding="utf-8")
    values = {}
    for name in names:
        m = re.search(r'^readonly %s="([^"]+)"' % re.escape(name), text, re.MULTILINE)
        if m is None:
            raise RuntimeError(
                '%s has no `readonly %s="..."` line' % (constants or CONSTANTS_SH, name)
            )
        values[name] = m.group(1)
    return values


def _stem_pins(stem: str, pins: dict[str, str] | None) -> dict[str, str]:
    names = PIN_TOKENS.get(stem, ())
    if not names:
        return {}
    return pins if pins is not None else pin_values(names)


def pin_fold(stem: str, text: str, pins: dict[str, str] | None = None) -> str:
    """Record time: each current pin value of `stem` becomes its token. `pins` overrides what `constants.sh` says."""
    for name, value in _stem_pins(stem, pins).items():
        text = re.sub(r"(?<![\d.])%s(?!\d|\.\d)" % re.escape(value), pin_token(name), text)
    return text


def pin_unfold(stem: str, text: str, pins: dict[str, str] | None = None) -> str:
    """Compare time: each token of `stem` becomes the CURRENT pin value."""
    for name, value in _stem_pins(stem, pins).items():
        text = text.replace(pin_token(name), value)
    return text


# --------------------------------------------------------------------------- The recorder: what a golden holds that NO token marks ---------------------------------------------------------------------------
#
# `host_fold` runs at RECORD time, so it covers only the variance somebody had already met when a golden was frozen. The twins are deleted and their goldens are final, so a variance met LATER cannot become a token without rewriting a frozen answer. On 2026-10-13 run 38389205702 was the first in which the three pytest legs ran to the end on GitHub's runner, and it met four at once, all invisible on the recording host because that host IS the recorder:
#
#   numeric ids     the recorder ran as 1000:1000 and `$(id -u):$(id -g)` froze that; the runner is 1001:1001.
#   directory size  the recorder's scratch was tmpfs, where `ls -l` prints a directory's entry count times 20 (`60`, `80`) and a matching `total`; ext4 prints `4096`, which also widens the size column and so re-pads every row.
#   readdir order   tmpfs lists a directory newest entry first, ext4 in hash order, and `find` prints whichever it is handed.
#   coreutils       the recorder's `mkdir`/`ln`/... are uutils (`mkdir: Already exists`), the runner's are GNU (`mkdir: cannot create directory ‘out’: File exists`).
#
# The helpers below are how a call site says which of these its answer carries. The first is an UNFOLD (the recorded value becomes this host's, and the port must then match it exactly); the rest are compare-time masks applied to BOTH sides, because no rewrite of the recorded text yields "what the twin would have printed here" without running the twin.
# `docs/agent-reference/TRAPS.md` *The same shape on the pytest lane* names the command that runs the suite as the runner would.
RECORDER_IDS = (1000, 1000)


def recorder_ids_here(text: str, template: str, ids: tuple[int, int] | None = None) -> str:
    """The recorder's `uid:gid`, inside `template`, becomes this process's effective ids, the ones `$(id -u)` and the Devbox report.

    `template` is the exact context the call site vouches for (`"chown\t-R\t%d:%d\t"`), with two `%d`: a bare `1000` anywhere else in the answer is somebody's data and stays literal.
    """
    here = ids if ids is not None else (os.geteuid(), os.getegid())
    return text.replace(template % RECORDER_IDS, template % here)


_LS_TOTAL_RE = re.compile(r"^total \d+$", re.MULTILINE)
_LS_ROW_RE = re.compile(
    r"^(?P<mode>[-bcdlpsD][-rwxsStTl]{9}[.+@]?)[ \t]+(?P<links>\d+)[ \t]+(?P<owner>\S+)[ \t]+"
    r"(?P<group>\S+)[ \t]+(?P<size>\d+)[ \t]+",
    re.MULTILINE,
)
DIR_SIZE_MARK = "<DIRSIZE>"
LS_TOTAL_MARK = "total <BLOCKS>"


def mask_ls_filesystem(text: str) -> str:
    """Compare-time, BOTH sides: what `ls -l` prints about the FILESYSTEM rather than about the files.

    A directory's size and the `total` line are the filesystem's block accounting, and the width `ls` pads the size column to follows the largest of them. So: `total N` loses its number, a DIRECTORY row loses its size, and every row's column padding collapses to one space. A regular file's size, every mode, link count, owner, group and name are still compared.
    """

    def row(m: re.Match[str]) -> str:
        size = DIR_SIZE_MARK if m["mode"].startswith("d") else m["size"]
        return " ".join((m["mode"], m["links"], m["owner"], m["group"], size)) + " "

    return _LS_ROW_RE.sub(row, _LS_TOTAL_RE.sub(LS_TOTAL_MARK, text))


def mask_coreutils_diagnostic(text: str, tool: str) -> str:
    """Compare-time, BOTH sides: one named coreutils tool's diagnostic line keeps the tool and loses the wording.

    The wording is the IMPLEMENTATION's (uutils against GNU, and GNU's own across locales), and a port that shells out to the tool prints whichever its host has. That the tool spoke, on which stream, where in the output and with what status are all still compared. `tool` is ONE name: a call site masks the tool its case makes fail, never the family, and pins the port's own line against the host's tool separately (`host_diagnostic`).
    """
    return re.sub(
        r"^%s: .*$" % re.escape(tool), "%s: <DIAGNOSTIC>" % tool, text, flags=re.MULTILINE
    )


def host_diagnostic(argv: list[str], cwd: str, locale: str) -> str:
    """What THIS host's tool prints on stderr for `argv`, run for real under `locale` (the one the differential gives its subjects; GNU quotes a path differently under `C` and `C.UTF-8`): the expectation a port that shells out must meet byte for byte, on a host whose wording the golden never saw."""
    result = subprocess.run(
        argv,
        cwd=cwd,
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "LC_ALL": locale, "LANG": locale},
        timeout=DEFAULT_TIMEOUT,
    )
    return result.stderr


# A CPython traceback's RENDERING is the interpreter's, not the program's. Two lines of it vary by minor version: 3.13 began echoing the source of a `python3 -c` snippet under its `File "<string>"` frame (3.12, the GitHub runner, has no source to echo), and the PEP 657 ruler (`~~~^^^`) under an echoed line appears or not by version and by how much of the line the failing expression spans.
# A subject that RUNS `python3 -c` (rather than forging the text) prints whichever its host renders, so a golden recorded on 3.14 cannot equal a 3.12 run byte for byte, and no token could be unfolded into "what this host would render" without running the snippet.
#
# So this one is a COMPARE-TIME MASK, applied by the call site to BOTH sides, and it removes only those two kinds of line inside a traceback: the source echo under a `<string>` frame, and a line made of nothing but `~` and `^`. The frame lines (file, line number, function), every echo under a real file's frame, the exception type and its message are all still compared.
_TB_START = "Traceback (most recent call last):"
_TB_FRAME_RE = re.compile(r'^  File "(?P<file>[^"]*)", line \d+')
_TB_RULER_RE = re.compile(r"^\s*[~^]+\s*$")


def mask_python_traceback(text: str) -> str:
    """Drop the interpreter-version-dependent lines of every CPython traceback in `text`; everything else is returned unchanged."""
    out: list[str] = []
    in_tb = False
    snippet = False
    for line in text.splitlines(keepends=True):
        bare = line.rstrip("\n")
        if bare == _TB_START:
            in_tb, snippet = True, False
        elif in_tb and not bare.startswith(" "):
            in_tb = False  # the exception line ends the block
        elif in_tb:
            frame = _TB_FRAME_RE.match(bare)
            if frame:
                snippet = frame["file"] == "<string>"
            elif _TB_RULER_RE.match(bare) or (snippet and bare.startswith("    ")):
                continue
        out.append(line)
    return "".join(out)


def _current_label() -> str:
    """The test that is asking, from pytest's own `PYTEST_CURRENT_TEST`.

    A call made from a fixture's setup is labelled `fixture`, not after the test that happened to trigger it first: which test sets up a module-scoped fixture depends on scheduling, and a key that moved with the scheduler would miss under xdist.
    """
    current = os.environ.get("PYTEST_CURRENT_TEST", "")
    node, _, phase = current.rpartition(" ")
    if not node:
        return "outside-pytest"
    if phase != "(call)":
        return "fixture"
    # xdist's `--dist loadgroup` appends `@<group>` to the node id of a test that sets `XDIST_GROUP`; a key that carried it would differ between `-n 0` (where a regolden records) and `-n 16`.
    return re.sub(r"(?<=[\w\]])@[\w.-]+$", "", node.split("::", 1)[-1])


def case_key(parts: list[str], *, work: tuple[str, ...], label: str | None) -> str:
    """`<label>#<content hash>[/<n>]`. `parts` are folded before hashing, so the key is the same on any machine; `/n` separates the n-th identical call inside one test (a call repeated after the test changed a fixture).

    An EXPLICIT `label` names a value shared by every call with the same content (a frozen input corpus read by several tests), so it gets no `/n`: the n-th read of one shared value is the same record, not a new one.
    """
    if label is not None:
        return goldenio.case_key(label, *[fold(p, work) for p in parts])
    name = _current_label()
    key = goldenio.case_key(name, *[fold(p, work) for p in parts])
    # Counted per TEST NODE (file included), not per label: two modules can hold a test of the same name whose calls hash alike (the promote and promote-hotfix differentials do), and a shared count would give the second module's first call a `/1` that depends on collection order.
    node = os.environ.get("PYTEST_CURRENT_TEST", "").rpartition(" ")[0]
    seen = _OCCURRENCE.get((node, key), 0)
    _OCCURRENCE[(node, key)] = seen + 1
    return key if seen == 0 else "%s/%d" % (key, seen)


def twin_key(
    script: str,
    *,
    env: dict[str, str] | None,
    cwd: str | None,
    tty: str | None,
    work: tuple[str, ...],
    label: str | None,
) -> str:
    """The key `twin_streams` uses: the command, the environment, cwd and tty."""
    child_env = BASE_ENV if env is None else env
    parts = [script, "tty=%s" % tty, "cwd=%s" % (cwd or repo())]
    parts += ["%s=%s" % (k, child_env[k]) for k in sorted(child_env)]
    return case_key(parts, work=work, label=label)


def load_golden(twin: str) -> tuple[dict, set[str], dict[str, dict]]:
    stem = golden_stem(twin)
    if stem not in _LOADED:
        path = golden_file(twin)
        header, silent, records = goldenio.read_golden(path)
        if header is None:
            raise AssertionError(
                "no golden for %s at %s. While the twin exists, freeze it with:\n  %s %s "
                '--source bash --reason "<why>"' % (twin, path, REGOLDEN_VERB, twin)
            )
        _LOADED[stem] = (header, silent, records)
    return _LOADED[stem]


def golden_answer(twin: str, key: str, work: tuple[str, ...] = ()) -> Answer:
    _header, silent, records = load_golden(twin)
    row = goldenio.lookup(silent, records, key)
    if row is None:
        raise AssertionError(
            "golden %s has no answer for %s. A NEW case has no bash left to record it from: "
            'add it with `%s %s --source port --reason "<why>"` and review the diff.'
            % (golden_stem(twin), key, REGOLDEN_VERB, twin)
        )
    stem = golden_stem(twin)
    out = pin_unfold(stem, goldenio.decode_field(row.get("out", "")))
    err = pin_unfold(stem, goldenio.decode_field(row.get("err", "")))
    return int(row["rc"]), unfold(host_unfold(out), work), unfold(host_unfold(err), work)


def _record(twin: str, key: str, answer: Answer, work: tuple[str, ...]) -> None:
    stem = golden_stem(twin)
    rc, out, err = answer
    RECORDED.setdefault(stem, {})[key] = (
        rc,
        pin_fold(stem, host_fold(fold(out, work))),
        pin_fold(stem, host_fold(fold(err, work))),
    )
    RECORDED_TWINS[stem] = str(twin)


def _work_tuple(work) -> tuple[str, ...]:
    return tuple(str(w) for w in (work if isinstance(work, (list, tuple)) else (work,)))


# What a file the twin did NOT write is recorded as, so "absent" and "empty" stay different answers.
ABSENT = "\x00absent"


def twin_run(
    twin: str,
    parts: list[str],
    bash,
    *,
    files=(),
    extras=None,
    port=None,
    work=(),
    label: str | None = None,
) -> tuple[int, str, str, dict[str, str]]:
    """The general seam, for a twin whose answer is more than two streams.

    `bash()` is how the differential ran the twin (any harness, any fixture) and returns `(rc, out, err)`; `parts` is what distinguishes this call inside its test. `files` are paths the twin WRITES (a `$GITHUB_OUTPUT`, a report): recorded after the run, and in compare mode written back from the golden (or removed, when the twin wrote nothing), so the test reads them exactly as
    it did. `extras` maps a name to a zero-argument callable read after the run (a call log, a hash of a written tree); compare mode returns the frozen strings. Each is a record of its own under `<key>|<name>`, so one bash run yields every record and compare mode runs nothing.
    """
    work_t = _work_tuple(work)
    key = case_key(list(parts), work=work_t, label=label)
    names = ["file%d" % i for i in range(len(files))]
    extras = extras or {}
    mode = regolden_mode(twin)
    if mode is None:
        rc, out, err = golden_answer(twin, key, work_t)
        for name, path in zip(names, files, strict=True):
            content = golden_answer(twin, "%s|%s" % (key, name), work_t)[1]
            if content == ABSENT:
                if os.path.lexists(path):
                    os.unlink(path)
            else:
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(content)
        frozen = {n: golden_answer(twin, "%s|%s" % (key, n), work_t)[1] for n in extras}
        return rc, out, err, frozen
    if mode == "bash":
        answer = bash()
    else:
        if port is None:
            raise RuntimeError(
                "%s cannot be re-recorded from the port: this call site passes no `port=`" % key
            )
        answer = port()
    rc, out, err = int(answer[0]), answer[1] or "", answer[2] or ""
    _record(twin, key, (rc, out, err), work_t)
    for name, path in zip(names, files, strict=True):
        try:
            with open(path, encoding="utf-8") as fh:
                content = fh.read()
        except FileNotFoundError:
            content = ABSENT
        _record(twin, "%s|%s" % (key, name), (0, content, ""), work_t)
    live = {}
    for name, fn in extras.items():
        live[name] = fn()
        _record(twin, "%s|%s" % (key, name), (0, live[name], ""), work_t)
    return rc, out, err, live


def twin_call(
    twin: str, parts: list[str], bash, *, port=None, work=(), label: str | None = None
) -> Answer:
    """`twin_run` for the common case: `(rc, out, err)` and nothing else."""
    rc, out, err, _ = twin_run(twin, parts, bash, port=port, work=work, label=label)
    return rc, out, err


def _to_json(value):
    """A harness's observables as JSON, keeping what JSON alone would lose: `bytes` (a written binary artifact) and `tuple` (a field compared with `==` against the port's tuple)."""
    if isinstance(value, bytes):
        return {"__bytes__": base64.b64encode(value).decode("ascii")}
    if isinstance(value, tuple):
        return {"__tuple__": [_to_json(v) for v in value]}
    if isinstance(value, list):
        return [_to_json(v) for v in value]
    if isinstance(value, dict):
        return {k: _to_json(v) for k, v in value.items()}
    return value


def _from_json(value):
    if isinstance(value, list):
        return [_from_json(v) for v in value]
    if isinstance(value, dict):
        if set(value) == {"__bytes__"}:
            return base64.b64decode(value["__bytes__"])
        if set(value) == {"__tuple__"}:
            return tuple(_from_json(v) for v in value["__tuple__"])
        return {k: _from_json(v) for k, v in value.items()}
    return value


def twin_tuple(
    twin: str,
    parts: list[str],
    bash,
    *,
    files=(),
    port=None,
    work=(),
    label: str | None = None,
) -> tuple:
    """`twin_run` for a harness whose bash side returns `(rc, out, err, *more)`.

    Many differentials return more than the streams: a `gh` call log, the bytes of a written file, a list of pushed tags. `more` is recorded as ONE JSON record under `<key>|more` and decoded back on compare, so a list stays a list and a string stays a string, and the call site keeps its own tuple shape after the twin is deleted. `files` are paths the twin writes, handled as `twin_run` handles them. `port` is the optional re-record seam, a zero-argument callable answering the same `(rc, out, err, *more)` from the port.
    """
    box: dict[str, list] = {}

    def run() -> Answer:
        result = tuple(bash())
        box["more"] = list(result[3:])
        return int(result[0]), result[1] or "", result[2] or ""

    def run_port() -> Answer:
        # The re-record seam: `port()` answers `(rc, out, err, *more)` for the same case, once the twin is deleted.
        result = tuple(port())
        box["more"] = list(result[3:])
        return int(result[0]), result[1] or "", result[2] or ""

    rc, out, err, extra = twin_run(
        twin,
        parts,
        run,
        files=files,
        extras={"more": lambda: json.dumps(_to_json(box["more"]), sort_keys=True)},
        port=run_port if port is not None else None,
        work=work,
        label=label,
    )
    return (rc, out, err, *_from_json(json.loads(extra["more"])))


_PYTEST_TMP_RE = re.compile(r"/[^\s:'\"]*?/pytest-\d+/(?:popen-gw\d+/)?[^/\s:'\"]+")
# pytest numbers every per-test directory (`<test name>0`, `<test name>1`), so a component that does not end in a digit is somebody's data and is not folded: under `--basetemp=.` a printed `./src/x.py` stays as it is. A directory whose own name ends in a digit (`./v2/x.py`) is indistinguishable from a numbered one and does fold.
_TMP_DIR_TAIL = r"/(?:popen-gw\d+/)?[\w.-]*\d(?![\w.-])"
# A run's explicit --basetemp, set by the root conftest's pytest_configure. pytest then puts tmp_path straight under that directory, with no pytest-<N> level for _PYTEST_TMP_RE to find (worklist #ad157280: 48 goldens of test_core_release_state_validator missed their fold under --basetemp).
_BASETEMP_RES: list[re.Pattern[str]] = []


def set_basetemp(basetemp: str | os.PathLike[str] | None) -> None:
    """Fold the per-test directories under an explicit `--basetemp` too, in both its spelled and resolved forms."""
    _BASETEMP_RES.clear()
    if not basetemp:
        return
    forms = {os.path.abspath(basetemp), os.path.realpath(basetemp)}
    _BASETEMP_RES.extend(re.compile(re.escape(form) + _TMP_DIR_TAIL) for form in sorted(forms))


def pytest_tmp_roots(*values: str) -> tuple[str, ...]:
    """The per-test pytest `tmp_path` directories named anywhere in `values`, as fold roots: a harness that passes paths as plain strings (an `--out` file, an env value) still records a machine-independent golden."""
    found: dict[str, None] = {}
    for value in values:
        for pattern in (_PYTEST_TMP_RE, *_BASETEMP_RES):
            for match in pattern.findall(str(value)):
                found[match] = None
    return tuple(found)


def twin_work(args, kw) -> tuple[str, ...]:
    """Every path-valued positional or keyword argument of a harness call: the scratch roots its answer may print, folded to stable tokens."""
    found = [a for a in args if isinstance(a, pathlib.PurePath)]
    found += [v for _k, v in sorted(kw.items()) if isinstance(v, pathlib.PurePath)]
    return tuple(str(p) for p in found)


def twin_result(
    twin: str, parts: list[str], fn, *, files=(), port=None, work=(), label: str | None = None
):
    """`twin_tuple` for a harness that returns a `CompletedProcess`, a `(CompletedProcess, *more)` tuple, a `(rc, out, err, *more)` tuple, or a dict of JSON-able observables; the same shape comes back in compare mode, so the call site does not change.

    The usual conversion of a differential whose `_run(subject, ...)` drives both sides: rename it `_run_live`, and route the twin through this seam in a new `_run`. `port` is the optional re-record seam, a zero-argument callable answering the same shapes from the port.
    """

    def adapt(source):
        def bash():
            result = source()
            if isinstance(result, dict):
                return (0, "", "", "dict", result)
            if isinstance(result, subprocess.CompletedProcess):
                return (result.returncode, result.stdout, result.stderr, "proc")
            if result and isinstance(result[0], subprocess.CompletedProcess):
                proc = result[0]
                return (proc.returncode, proc.stdout, proc.stderr, "proc+", *result[1:])
            return (*result[:3], "tuple", *result[3:])

        return bash

    rc, out, err, shape, *more = twin_tuple(
        twin,
        parts,
        adapt(fn),
        files=files,
        port=adapt(port) if port is not None else None,
        work=work,
        label=label,
    )
    if shape == "dict":
        return more[0]
    if shape == "proc":
        return subprocess.CompletedProcess([], rc, out, err)
    if shape == "proc+":
        return (subprocess.CompletedProcess([], rc, out, err), *more)
    return (rc, out, err, *more)


def twin_streams(
    twin: str,
    script: str,
    *,
    port=None,
    env: dict[str, str] | None = None,
    cwd: str | None = None,
    tty: str | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    work=(),
    label: str | None = None,
) -> Answer:
    """What `bash_streams(script, ...)` answered for the twin, from the golden.

    `twin` is the bash file's repo-relative path; `script` is the exact command the differential used to run it (it is part of the key). `work` lists the scratch roots this case built (a `tmp_path`, a fixture clone) so paths under them fold to stable tokens. `port`, a zero-argument callable returning the port's `(rc, out, err)` for the same case, is only needed to re-record
    from the port after the twin is deleted.
    """
    work_t = _work_tuple(work)
    key = twin_key(script, env=env, cwd=cwd, tty=tty, work=work_t, label=label)
    mode = regolden_mode(twin)
    if mode is None:
        return golden_answer(twin, key, work_t)
    if mode == "bash":
        answer = bash_streams(script, env=env, cwd=cwd, tty=tty, timeout=timeout)
    else:
        if port is None:
            raise RuntimeError(
                "%s cannot be re-recorded from the port: this call site passes no `port=`" % key
            )
        answer = port()
    _record(twin, key, answer, work_t)
    return answer


# Twins whose `.sh` is kept as a one-line shim over the port because a drift-locked tree (`.ci/breakpoint`) tests the path with -x. Their golden stays the frozen bash answer, but the golden's `twin_blob` names the ORIGINAL bash, so the live file is held to the shim shape instead of the blob, and a freeze `--source bash` is refused (it would record the port as if it were bash).
SHIMMED_TWINS = frozenset(
    {
        ".ci/scripts/infra/ci-pull-images.sh",
        ".ci/scripts/infra/ci-start-elite.sh",
        ".ci/scripts/infra/ci-stop-elite.sh",
    }
)
SHIM_LINE_RE = re.compile(
    r'^PYTHONPATH="\$\(dirname "\$\{BASH_SOURCE\[0\]\}"\)/\.\./\.\.\$\{PYTHONPATH:\+:\$PYTHONPATH\}" '
    r'exec python3 (?:-P )?-m (?P<module>rediacc_ci(?:\.\w+)+) "\$@"$'
)
MAIN_GUARD_RE = re.compile(r"""^if\s+__name__\s*==\s*['"]__main__['"]\s*:""", re.MULTILINE)


def shim_problem(twin: str) -> str | None:
    """None when `twin` is a well-formed shim (executable, one effective line, a module `rediacc_ci` can import and `python3 -m` can run), else why not.

    The line resolves its own directory with `dirname`, not `${BASH_SOURCE[0]%/*}`, because `%/*` leaves a bare `x.sh` unchanged and `bash x.sh` from the shim's own directory then built `x.sh/../..` (review finding 820e5332.1).
    """
    path = paths.repo_root() / twin
    if not os.access(path, os.X_OK):
        return "%s is not executable" % twin
    lines = [
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#") and line.strip() != "set -euo pipefail"
    ]
    if len(lines) != 1:
        return "%s holds %d effective lines, a shim holds one" % (twin, len(lines))
    match = SHIM_LINE_RE.match(lines[0])
    if match is None:
        return "%s: the effective line is not the shim form: %s" % (twin, lines[0])
    module = match["module"]
    try:
        found = importlib.util.find_spec(module)
    except (ImportError, ValueError):
        found = None
    if found is None:
        return "%s names %s, which does not import" % (twin, module)
    # find_spec only locates the module; `python3 -m` runs it as __main__, so a module with no entry guard would exit 0 having done nothing (review finding 820e5332.2).
    origin = found.origin if found.origin and found.origin.endswith(".py") else None
    if origin is None or not MAIN_GUARD_RE.search(pathlib.Path(origin).read_text(encoding="utf-8")):
        return '%s names %s, which has no `if __name__ == "__main__"` entry point' % (twin, module)
    return None


def blob_sha(path: str) -> str:
    """`git hash-object` of the file as recorded: the sha `git cat-file -p` answers once it is committed, and the one a reader of a deleted twin needs."""
    proc = subprocess.run(
        ["git", "hash-object", "--", path],
        capture_output=True,
        text=True,
        check=True,
        cwd=repo(),
    )
    return proc.stdout.strip()


class ShrinkRefusedError(RuntimeError):
    """A re-record would write a golden that lost case ids the committed one has."""


def lost_cases(stem: str) -> list[str]:
    """The case ids the committed golden of `stem` holds that the recorded run did not produce."""
    _header, old_silent, old_records = goldenio.read_golden(golden_file(RECORDED_TWINS[stem]))
    return sorted((set(old_silent) | set(old_records)) - set(RECORDED[stem]))


def write_recorded(
    source: str,
    reason: str,
    only: set[str] | None = None,
    keep_unseen: bool = False,
    allow_shrink: bool = False,
) -> list[str]:
    """Flush `RECORDED` into the goldens. Returns one summary line per stem.

    Merged through the hooks' `diff_and_mark`, so a first freeze writes no markers, an unchanged re-record is a byte-identical no-op, and a moved value carries `intentional: <reason>`. A key the old golden had and this run never asked for is a lost case: it is REFUSED (`ShrinkRefusedError`, naming the ids) unless `keep_unseen` (a selective re-record that carries the unseen records over) or `allow_shrink` (the case no longer exists, so it is dropped and counted) is set.
    """
    if not (keep_unseen or allow_shrink):
        # Checked for every stem before any golden is written, so a refusal leaves all of them as they were.
        lost = {
            stem: ids
            for stem in sorted(RECORDED)
            if (only is None or stem in only) and (ids := lost_cases(stem))
        }
        if lost:
            raise ShrinkRefusedError(
                "; ".join(
                    "%s would lose %d case(s) the committed golden holds: %s"
                    % (stem, len(ids), ", ".join(ids))
                    for stem, ids in lost.items()
                )
            )
    lines = []
    for stem in sorted(RECORDED):
        if only is not None and stem not in only:
            continue
        twin = RECORDED_TWINS[stem]
        if source == "bash" and str(twin) in SHIMMED_TWINS:
            raise RuntimeError(
                "%s is a shim over its port: a bash freeze would record the port as bash" % twin
            )
        path = golden_file(twin)
        old_header, old_silent, old_records = goldenio.read_golden(path)
        answers = {k: (str(v[0]), v[1], v[2]) for k, v in RECORDED[stem].items()}
        silent, records, changed = goldenio.diff_and_mark(answers, old_silent, old_records, reason)
        dropped = (set(old_silent) | set(old_records)) - set(answers)
        header_source = source
        if keep_unseen:
            # A selective re-record (`regolden.py -k`): the cases this run did not ask about keep exactly the record they had, marker and all.
            carried = dropped & (set(old_silent) | set(old_records))
            silent |= dropped & set(old_silent)
            records.update({k: old_records[k] for k in dropped if k in old_records})
            dropped = set()
            # The carried cases were recorded by whoever wrote the old header; when that was another source, the file is mixed and the header must not claim all of it for this run's source.
            old_source = (old_header or {}).get("source", "")
            if carried and old_source and old_source != source:
                header_source = "mixed"
        if source == "bash":
            blob = blob_sha(twin)
        else:
            blob = (old_header or {}).get("twin_blob", "")
            if not blob:
                raise RuntimeError("%s: no twin_blob to carry over; freeze from bash first" % stem)
        header = {
            "bash_version": goldenio.bash_version_line()
            if source == "bash"
            else (old_header or {}).get("bash_version", ""),
            "case_count": len(silent) + len(records),
            "source": header_source,
            "twin": twin,
            "twin_blob": blob,
        }
        goldenio.write_golden(path, header, silent, records)
        lines.append(
            "%s: %d case(s), %d silent -> %s (%d changed, %d dropped)"
            % (
                stem,
                len(silent) + len(records),
                len(silent),
                os.path.relpath(path, repo()),
                len(changed),
                len(dropped),
            )
        )
    return lines

"""Differential: `.ci/rediacc_ci/private/concurrent_fork_isolation_test.py` against its twin `.ci/scripts/private/concurrent-fork-isolation-test.sh`.

WHY A DIFFERENTIAL AND NOT A UNIT TEST. The claim a port makes is not "the new code is correct", it is "the new code says what the old code said". Only running BOTH, on the same fixture, in the same run, can support that.

-----------------------------------------------------------------------------
NOTHING REAL IS EVER INVOKED, AND THE VM IS NOT THE OBSTACLE PEOPLE EXPECT
-----------------------------------------------------------------------------
The twin drives a worker VM: `rdc machine setup`, `rdc repo create/fork/up`, and seven `ssh` payloads that read `ss`, `bpftool` and per-repository docker sockets. None of that runs here, and skipping it costs less than it looks like it should, because EVERY FACT THE SCRIPT ACTS ON ARRIVES AS A CHILD PROCESS'S STDOUT. The VM decides what those strings ARE; it
decides nothing about what the script DOES with them. So `ssh`, `rdc` and `whoami` are canned recording fakes, and `sort` is a recording PASSTHROUGH to the real tool (so a pipeline still behaves like a pipeline).

WHAT THIS DELIBERATELY DOES NOT PROVE: that a real `ss -Hltnp4` prints what the fixture prints. Neither subject can prove that without hardware, and the twin exists to be run by hand against hardware.

-----------------------------------------------------------------------------
WHAT IS COMPARED, AND WHY THE CALL LOG IS THE MOST IMPORTANT OF THE FOUR
-----------------------------------------------------------------------------
Exit code, stdout, stderr, and the CALL LOG of every external. The call log carries what no stream can: that `sort -u` is a process of its own, and the order in which the worker is set up, the parent is made and forked, and both are taken away.

-----------------------------------------------------------------------------
THE ONE NORMALISATION, AND THE EVIDENCE THAT IT IS NOT HIDING A DIVERGENCE
-----------------------------------------------------------------------------
`sort -u` HAS NO POSITION IN THIS LOG. The twin runs it inside a PROCESS SUBSTITUTION (`done < <(printf ... | sort -u)`), which the shell never waits for at all, so its line may land arbitrarily late.

So the call log is split rather than reordered. `_split_drifting` removes every record of `sort`, which this script invokes in no other position, and returns them SORTED, as a multiset. Every other record of a run keeps its exact order and is compared as a sequence, which is the whole of the phase ordering.

`test_the_drift_split_removes_only_sort` pins that the split is not a general sort, and the anti-vacuity test asserts the drifting multiset by count and argv so nothing is merely discarded.

-----------------------------------------------------------------------------
THE ONE KNOWN DIVERGENCE, ASSERTED RATHER THAN HIDDEN
-----------------------------------------------------------------------------
`common.sh` logs with `echo -e`, which INTERPRETS backslash escapes in the message; `rediacc_ci.log` formats the message as data. Four of the twin's messages interpolate remote output, so a bind address containing `\\t` prints differently on the two sides. That is a pre-existing, deliberate ruling of this tree (`rediacc_ci/log.py`, "A SECOND DIVERGENCE, and this one is a bug being
dropped rather than a decision"), and `test_backslashes_in_remote_output_are_the_one_known_divergence` asserts BOTH sides of it so nobody "fixes" the Python to match a bug.

-----------------------------------------------------------------------------
THE ONE MASK
-----------------------------------------------------------------------------
Bash prefixes its own diagnostics with `<$0>: line <n>: `, naming the file it is running; the port composes the same prefix from `sys.argv[0]` and its own live frame. Those can never be equal, so `_mask` collapses exactly that prefix on both sides. `test_the_mask_does_not_hide_the_message` pins it.
"""

import json
import pathlib
import re
import shutil
import subprocess
import sys
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bash_dialect
from rediacc_ci.private import concurrent_fork_isolation_test as port
from rediacc_ci.tests import differential as diff

ROOT = paths.repo_root()
TWIN = ROOT / ".ci" / "scripts" / "private" / "concurrent-fork-isolation-test.sh"
PORT = ROOT / ".ci" / "rediacc_ci" / "private" / "concurrent_fork_isolation_test.py"

TWIN_REL = pathlib.PurePosixPath(".ci/scripts/private/concurrent-fork-isolation-test.sh")
PORT_REL = pathlib.PurePosixPath(".ci/rediacc_ci/private/concurrent_fork_isolation_test.py")

# The three tools whose real behaviour needs hardware or a network. Each returns canned bytes chosen by the FIRST rule whose `match` is a substring of its NUL-joined argv, and each rule's `responses` are consumed in order with the last one repeating.
# A healthy subject finishes in about a second; this bounds a hang into a named failure.
SUBJECT_TIMEOUT = 60

CANNED_TOOLS = ("ssh", "rdc", "whoami")

# The tools whose real behaviour is hermetic and IS wanted: a passthrough records the argv and then `execv`s the real binary, so the bind list is really sorted and deduplicated.
PASSTHROUGH_TOOLS = ("sort",)

# Everything both subjects need once PATH is rebuilt from scratch. NAMED rather than derived, because a PATH built by copying "everything except the fakes" is a PATH nobody can state, and the first tool it forgot would look like a divergence in the subject rather than a hole in the harness.
#
# `uname` IS DELIBERATELY REAL AND UNRECORDED. `common.sh:509` runs
# `CI_OS="$(detect_os)"` at source time, which is the library probing its host;
# the port does not source common.sh and so does not probe. A recording fake would turn that into a call-log divergence about something neither subject does on purpose, and a MISSING `uname` would put two `command not found` lines on the twin's stderr that the port has no way to produce.
NEEDED = ("bash", "sh", "python3", "uname", "env", "dirname", "ls", "cut")

# SIGPIPE TAKES ITS DEFAULT, as in a C tool such as the real ssh: a fake whose reader is gone (`head` absent) dies silently. Python ignores SIGPIPE and instead printed a BrokenPipeError traceback whose wording and caret lines are the interpreter's version (3.14 here, 3.12 on the GitHub runner, PR #591 CI 2026-10-01), so the frozen twin stderr carried bytes of the
# fixture's Python rather than of either subject.
FAKE_CANNED = """#!/usr/bin/env python3
import json, pathlib, signal, sys
signal.signal(signal.SIGPIPE, signal.SIG_DFL)
NAME = %(name)r
RULES = %(rules)r
with pathlib.Path(%(log)r).open("a", encoding="utf-8") as fh:
    fh.write("\\t".join([NAME, *sys.argv[1:]]) + "\\n")
state_path = pathlib.Path(%(state)r)
state = json.loads(state_path.read_text()) if state_path.exists() else {}
joined = "\\x00".join(sys.argv[1:])
out, err, rc = "", "", 0
for index, rule in enumerate(RULES):
    if rule["match"] in joined:
        key = "%%s:%%d" %% (NAME, index)
        seen = state.get(key, 0)
        state[key] = seen + 1
        chosen = rule["responses"][min(seen, len(rule["responses"]) - 1)]
        out, err, rc = chosen.get("out", ""), chosen.get("err", ""), chosen.get("rc", 0)
        break
state_path.write_text(json.dumps(state))
sys.stdout.write(out)
sys.stdout.flush()
sys.stderr.write(err)
sys.stderr.flush()
sys.exit(rc)
"""

FAKE_PASSTHROUGH = """#!/usr/bin/env python3
import os, pathlib, sys
with pathlib.Path(%(log)r).open("a", encoding="utf-8") as fh:
    fh.write("\\t".join([%(name)r, *sys.argv[1:]]) + "\\n")
os.execv(%(real)r, [%(name)r, *sys.argv[1:]])
"""

# The rules every case starts from: a run in which all three assertions hold.
HEALTHY_RULES: dict[str, list[dict]] = {
    "ssh": [
        {"match": "ss -Hltnp4", "responses": [{"out": "127.0.1.1:5432\n127.0.2.1:5432\n"}]},
        {"match": "com.docker.compose.project", "responses": [{"out": "0\n"}]},
    ],
    "whoami": [{"match": "", "responses": [{"out": "harness-user\n"}]}],
}

# `printf ... | sort -u` runs inside a process substitution, so its place in the log is a scheduling outcome: it is compared as a multiset instead of in sequence.
DRIFTING_TOOLS = ("sort",)

# A recorded call starts with one of these names followed by a TAB or a line end; anything else is a continuation line of a multi-line `ssh` payload.
RECORD_START = re.compile(r"^(%s)(\t|$)" % "|".join(sorted({*CANNED_TOOLS, *PASSTHROUGH_TOOLS})))

SHELL_PREFIX = re.compile(r"^[^\n]*?: line \d+: ", re.MULTILINE)


def _mask(text: str, root: pathlib.Path, tmp: pathlib.Path) -> str:
    text = SHELL_PREFIX.sub("<shell>: ", text)
    return text.replace(str(root), "<root>").replace(str(tmp), "<tmp>")


def _records(raw: str) -> list[str]:
    """Split the call log into records. `ssh` payloads span many lines, so a naive `splitlines()` would shred two of the seven remote scripts."""
    records: list[str] = []
    current: str | None = None
    # ONE trailing newline is the last record's TERMINATOR, not part of it. Any newline INSIDE a record is kept, because `PROJECTS_CMD` genuinely ends
    # with one and the empty continuation line it leaves is real.
    raw = raw.removesuffix("\n")
    for line in raw.split("\n"):
        if RECORD_START.match(line):
            if current is not None:
                records.append(current)
            current = line
        elif current is not None:
            current = "%s\n%s" % (current, line)
    if current is not None:
        records.append(current)
    return records


def _split_drifting(records: list[str]) -> tuple[list[str], list[str]]:
    """Separate the ordered spine from `sort`, whose place is not fixed.

    Deliberately NOT a global sort and NOT a whole-log multiset: the order of everything that is not concurrent is exactly what this differential exists to compare, and sorting it would throw away the phase ordering along with the race. The removed records are returned sorted so they can still be compared for presence and argv.
    """
    ordered = [r for r in records if r.split("\t")[0] not in DRIFTING_TOOLS]
    drifting = sorted(r for r in records if r.split("\t")[0] in DRIFTING_TOOLS)
    return ordered, drifting


def _fixture(tmp_path: pathlib.Path) -> pathlib.Path:
    """A tree shaped like the repository, holding COPIES of both subjects.

    Copies, because the twin sources `common.sh` through `$BASH_SOURCE/../lib` and would otherwise reach the tracked one, and because a subject run out of the real checkout could touch it.
    """
    root = tmp_path.resolve() / "tree"
    (root / ".ci" / "scripts" / "private").mkdir(parents=True, exist_ok=True)
    (root / ".ci" / "scripts" / "lib").mkdir(parents=True, exist_ok=True)
    (root / ".ci" / "rediacc_ci" / "private").mkdir(parents=True, exist_ok=True)
    if TWIN.is_file():  # only a re-freeze from bash runs it; compare mode never does
        shutil.copy2(TWIN, root / TWIN_REL)
    (root / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    shutil.copy2(
        ROOT / ".ci" / "config" / "well-known.env", root / ".ci" / "config" / "well-known.env"
    )
    shutil.copy2(
        ROOT / ".ci" / "config" / "well-known.generated.sh",
        root / ".ci" / "config" / "well-known.generated.sh",
    )
    shutil.copy2(PORT, root / PORT_REL)
    return root


def _binder(
    tmp_path: pathlib.Path,
    *,
    absent: tuple[str, ...] = (),
    rules: dict[str, list[dict]] | None = None,
) -> str:
    """The COMPLETE PATH for one case: named real tools, plus the four fakes.

    `absent` names fakes to LEAVE OUT, which is how every `command not found` arm is driven. Each exclusion is asserted, because a probe that cannot fire is indistinguishable from a subject that cannot fail.
    """
    merged = json.loads(json.dumps(HEALTHY_RULES))
    for name, extra in (rules or {}).items():
        merged[name] = extra + merged.get(name, [])

    binder = tmp_path.resolve() / "bin"
    if binder.exists():
        shutil.rmtree(binder)
    binder.mkdir(parents=True)
    for tool in NEEDED:
        target = shutil.which(tool)
        if target is not None:
            (binder / tool).symlink_to(target)

    log = str(tmp_path.resolve() / "calls.log")
    state = str(tmp_path.resolve() / "fake-state.json")

    for name in CANNED_TOOLS:
        if name in absent:
            continue
        fake = binder / name
        fake.write_text(
            FAKE_CANNED
            % {
                "name": name,
                "rules": merged.get(name, []),
                "log": log,
                "state": state,
            },
            encoding="utf-8",
        )
        fake.chmod(0o755)

    for name in PASSTHROUGH_TOOLS:
        if name in absent:
            continue
        real = shutil.which(name)
        assert real is not None, "the host has no %s; the harness cannot pass through to it" % name
        fake = binder / name
        fake.write_text(
            FAKE_PASSTHROUGH % {"name": name, "real": real, "log": log}, encoding="utf-8"
        )
        fake.chmod(0o755)

    assert shutil.which("bash", path=str(binder)), "the restricted PATH cannot run the twin"
    assert shutil.which("python3", path=str(binder)), "the restricted PATH cannot run the port"
    for name in absent:
        assert shutil.which(name, path=str(binder)) is None, (
            "the probe cannot fire: %s is still reachable on the scratch PATH" % name
        )
    return str(binder)


def _run(
    subject: pathlib.PurePosixPath,
    root: pathlib.Path,
    tmp_path: pathlib.Path,
    binder: str,
    argv: tuple[str, ...] = (),
    env_extra: dict[str, str] | None = None,
) -> dict[str, typing.Any]:
    """One subject's four observables. The TWIN's come from its frozen golden (PLAN-retire-bash-oracles B3); the port is driven live."""
    if subject != TWIN_REL:
        return _live(subject, root, tmp_path, binder, argv, env_extra)
    cell: dict[str, dict[str, typing.Any]] = {}

    def side(which: pathlib.PurePosixPath):
        def run():
            cell["v"] = _live(which, root, tmp_path, binder, argv, env_extra)
            return cell["v"]["exit"], cell["v"]["stdout"], cell["v"]["stderr"]

        return run

    def field(name: str):
        def read() -> str:
            value = cell["v"][name]
            if value is None:
                return diff.ABSENT
            return value if isinstance(value, str) else json.dumps(value)

        return read

    rc, out, err, got = diff.twin_run(
        str(TWIN_REL),
        ["argv=%r" % (argv,), "env=%r" % (sorted((env_extra or {}).items()),)],
        side(TWIN_REL),
        port=side(PORT_REL),
        extras={n: field(n) for n in ("calls", "drifting")},
        work=(str(tmp_path.resolve()),),
    )
    return {
        "exit": rc,
        "stdout": out,
        "stderr": err,
        "calls": json.loads(got["calls"]),
        "drifting": json.loads(got["drifting"]),
    }


def _live(
    subject: pathlib.PurePosixPath,
    root: pathlib.Path,
    tmp_path: pathlib.Path,
    binder: str,
    argv: tuple[str, ...] = (),
    env_extra: dict[str, str] | None = None,
) -> dict[str, typing.Any]:
    """Drive one subject from a NEUTRAL cwd and collect all four observables.

    The fakes' state file and call log are removed FIRST, so the second subject sees the same canned sequence as the first rather than continuing it.
    """
    cwd = tmp_path.resolve() / "elsewhere"
    cwd.mkdir(exist_ok=True)
    for leftover in ("calls.log", "fake-state.json"):
        (tmp_path.resolve() / leftover).unlink(missing_ok=True)
    scratch = tmp_path.resolve() / "scratch"
    if scratch.exists():
        shutil.rmtree(scratch)

    env = {
        "PATH": binder,
        "HOME": str(tmp_path.resolve() / "home"),
        "USER": "harness-user",
        "PYTHONDONTWRITEBYTECODE": "1",
        # The port imports `rediacc_ci.log`; the COPY under the fixture is what runs, so the package has to come from the real checkout. This is the only thing the fixture borrows from outside itself.
        "PYTHONPATH": str(ROOT / ".ci"),
    }
    for name, value in (env_extra or {}).items():
        if value is None:
            env.pop(name, None)
        else:
            env[name] = value

    runner = "bash" if subject.suffix == ".sh" else "python3"
    try:
        proc = subprocess.run(
            [runner, str(root / subject), *argv],
            capture_output=True,
            env=env,
            cwd=str(cwd),
            check=False,
            timeout=SUBJECT_TIMEOUT,
        )
    except subprocess.TimeoutExpired as exc:
        pytest.fail(
            "%s did not finish within %s s (a hung subject, not a divergence); stderr so far: %r"
            % (subject, SUBJECT_TIMEOUT, (exc.stderr or b"")[-400:])
        )
    log = tmp_path.resolve() / "calls.log"
    raw = log.read_text(encoding="utf-8") if log.exists() else ""
    calls, drifting = _split_drifting(_records(raw))

    def decode(raw_bytes):
        return raw_bytes.decode("utf-8", "surrogateescape")

    def mask(line):
        return _mask(line, root, tmp_path.resolve())

    return {
        "exit": proc.returncode,
        "stdout": _mask(decode(proc.stdout), root, tmp_path.resolve()),
        "stderr": _mask(decode(proc.stderr), root, tmp_path.resolve()),
        "calls": [mask(line) for line in calls],
        "drifting": [mask(line) for line in drifting],
    }


def _ssh_rule(match: str, *responses: dict) -> dict[str, list[dict]]:
    """One overriding `ssh` rule, prepended so it wins over the healthy one."""
    return {"ssh": [{"match": match, "responses": list(responses)}]}


def _rdc_rule(match: str, *responses: dict) -> dict[str, list[dict]]:
    """One overriding `rdc` rule, matched against the NUL-joined argv."""
    return {"rdc": [{"match": match, "responses": list(responses)}]}


CASES = [
    pytest.param({}, {}, id="all-three-assertions-hold"),
    pytest.param({}, {"argv": ("--anything",)}, id="arguments-are-ignored-entirely"),
    # -- phase 2: the fork's `up` is the renet#60 failure -------------------
    pytest.param(
        {
            "rules": _rdc_rule(
                "up\x00bindrace-parent:child@worker-1", {"out": "o\n", "err": "e\n", "rc": 9}
            )
        },
        {},
        id="fork-up-fails-and-dumps-five-diagnostics",
    ),
    # -- phase 3: bind isolation -------------------------------------------
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n"})},
        {},
        id="one-listener-is-not-enough",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": ""})},
        {},
        id="no-listeners-still-prints-one-blank-indented-line",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n0.0.0.0:5432\n"})},
        {},
        id="a-wildcard-bind-is-renet60-regressed",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "*:5432\n127.0.1.1:5432\n"})},
        {},
        id="the-star-spelling-of-the-wildcard-too",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n10.0.0.5:5432\n"})},
        {},
        id="a-non-loopback-bind-is-refused-by-the-regex",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n127.0.1.1:5432\n"})},
        {},
        id="two-listeners-on-one-address-is-isolation-violated",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n", "err": "x\n", "rc": 255})},
        {},
        id="a-failing-binds-ssh-is-swallowed-by-the-inner-or-true",
    ),
    pytest.param(
        {"rules": _ssh_rule("ss -Hltnp4", {"out": "\n\n127.0.1.1:5432\n\n127.0.2.1:5432\n\n\n"})},
        {},
        id="blank-lines-in-the-bind-list-are-dropped",
    ),
    # -- phase 4: renet#59, and bash arithmetic on the answer ---------------
    pytest.param(
        {
            "rules": _ssh_rule(
                "com.docker.compose.project", {"out": "2\n", "err": "/x.sock owns 2\n"}
            )
        },
        {},
        id="two-projects-on-one-daemon-is-renet59-regressed",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "", "err": "no\n", "rc": 255})},
        {},
        id="a-failing-projects-ssh-ENDS-the-run-there-is-no-or-true-here",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": ""})},
        {},
        id="an-empty-project-count-is-arithmetic-zero",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "1 2\n"})},
        {},
        id="a-two-field-project-count-is-a-bash-arithmetic-syntax-error",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "abc\n"})},
        {},
        id="a-word-project-count-is-a-NOUNSET-abort",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "08\n"})},
        {},
        id="a-zero-padded-eight-is-value-too-great-for-base",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "  7  \n"})},
        {},
        id="surrounding-whitespace-is-skipped-by-the-arithmetic-lexer",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "0x1f\n"})},
        {},
        id="a-hex-project-count-is-read-in-base-sixteen",
    ),
    pytest.param(
        {"rules": _ssh_rule("com.docker.compose.project", {"out": "010\n"})},
        {},
        id="a-zero-padded-project-count-is-read-as-OCTAL",
    ),
    # -- phase 0 and 1 ------------------------------------------------------
    pytest.param(
        {"rules": _rdc_rule("machine\x00add", {"out": "already\n", "err": "conflict\n", "rc": 1})},
        {},
        id="a-machine-that-is-already-registered-only-warns",
    ),
    pytest.param(
        {"rules": _rdc_rule("config\x00ssh\x00set", {"out": "noise\n", "err": "bad\n", "rc": 3})},
        {},
        id="a-failing-config-ssh-set-ends-the-run-with-its-own-status",
    ),
    pytest.param(
        {"rules": _rdc_rule("machine\x00setup", {"err": "no\n", "rc": 2})},
        {},
        id="a-failing-machine-setup-ends-the-run-before-any-cleanup-debris",
    ),
    pytest.param(
        {"rules": _rdc_rule("repo\x00create", {"err": "exists\n", "rc": 5})},
        {},
        id="a-failing-repo-create-ends-the-run",
    ),
    # -- the environment ----------------------------------------------------
    pytest.param(
        {},
        {
            "env_extra": {
                "VM_NET_BASE": "10.9.8",
                "VM_WORKERS": "42 43",
                "SSH_USER": "bob",
                "SSH_KEY": "/k/ey",
                "MACHINE_NAME": "w9",
            }
        },
        id="all-five-overrides-are-honoured-and-only-the-first-worker-is-used",
    ),
    pytest.param(
        {},
        {
            "env_extra": {
                "VM_NET_BASE": "",
                "VM_WORKERS": "",
                "SSH_USER": "",
                "SSH_KEY": "",
                "MACHINE_NAME": "",
            }
        },
        id="an-empty-override-takes-the-default-not-the-empty-string",
    ),
    pytest.param(
        {}, {"env_extra": {"VM_WORKERS": "   "}}, id="a-blank-VM_WORKERS-is-an-unbound-array-abort"
    ),
    pytest.param(
        {},
        {"env_extra": {"VM_WORKERS": "7 8\n9"}},
        id="read--ra-consumes-ONE-line-so-a-second-line-is-unreachable",
    ),
    pytest.param({}, {"env_extra": {"USER": ""}}, id="no-USER-falls-through-to-whoami"),
    pytest.param({}, {"env_extra": {"USER": None}}, id="an-unset-USER-does-the-same"),
    pytest.param(
        {},
        {"env_extra": {"SSH_KEY": "/has a space/key"}},
        id="an-ssh-key-path-with-a-space-stays-one-argument",
    ),
    # -- missing tools ------------------------------------------------------
    pytest.param({"absent": ("ssh",)}, {}, id="ssh-is-not-on-path"),
    pytest.param({"absent": ("rdc",)}, {}, id="rdc-is-not-on-path"),
    pytest.param({"absent": ("sort",)}, {}, id="sort-is-not-on-path"),
]


@pytest.mark.parametrize(("binder_kw", "run_kw"), CASES)
def test_port_and_twin_agree(tmp_path, binder_kw, run_kw):
    root = _fixture(tmp_path)
    binder = _binder(tmp_path, **binder_kw)

    old = _run(TWIN_REL, root, tmp_path, binder, **run_kw)
    new = _run(PORT_REL, root, tmp_path, binder, **run_kw)

    for field in ("exit", "stdout", "stderr", "calls", "drifting"):
        assert new[field] == old[field], "%s diverged:\n twin: %r\n port: %r" % (
            field,
            old[field],
            new[field],
        )


def test_every_external_is_reached_in_order_on_the_passing_run(tmp_path):
    """ANTI-VACUITY, and the strongest claim in the file. Every comparison above is worthless if the run never orchestrated anything, and a port that printed the same log lines while spawning nothing would satisfy a stdout-only comparison exactly."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path)
    out = _run(PORT_REL, root, tmp_path, binder)
    assert out["exit"] == 0, out

    names = [line.split("\t")[0] for line in out["calls"]]
    assert len(out["calls"]) == 18, names
    assert names.count("ssh") == 2, "the binds and the projects"
    # Sixteen CLI calls: three in phase 0, eight across the two cleanups, and five doing the actual work.
    assert names.count("rdc") == 16, names

    # The drifting member by exact argv, so the multiset comparison in the parametrized cases is not merely discarding it.
    assert [line.split("\t") for line in out["drifting"]] == [["sort", "-u"]], out["drifting"]

    # The phase order, reduced to the six commands that define it.
    spine = [
        line.split("\t")[1:4]
        for line in out["calls"]
        if line.startswith("rdc\t") and line.split("\t")[1] in ("repo", "machine")
    ]
    assert ["machine", "setup", "worker-1"] in spine
    assert spine.index(["machine", "setup", "worker-1"]) < spine.index(
        ["repo", "create", "bindrace-parent"]
    ), spine

    forks = [line.split("\t")[1:] for line in out["calls"] if line.startswith("rdc\trepo\tfork")]
    assert forks == [
        ["repo", "fork", "bindrace-parent@worker-1", "--tag", "child"],
    ], forks


def test_the_double_tick_is_a_defect_pinned_rather_than_repaired(tmp_path):
    """A COSMETIC DEFECT IN THE TWIN. Two `log_info` calls open their message
    with a literal U+2713 and `log_info` already prefixes one, so the twin
    prints two. Reproduced exactly; the day the twin drops one of them this goes red and names the decision instead of letting a port drift."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path)
    for subject in (TWIN_REL, PORT_REL):
        out = _run(subject, root, tmp_path, binder)
        assert "✓ ✓ 2 distinct loopback binds" in out["stderr"], out["stderr"]
        assert "✓ ✓ each per-network daemon hosts at most one compose project" in out["stderr"]
        assert out["stderr"].count("✓ ✓") == 2, out["stderr"]
        # ...and the one message that is correctly single-ticked stays that way.
        assert "✓ PASS: parent + fork running" in out["stderr"]


def test_a_healthy_run_is_not_refused(tmp_path):
    """THE NEGATIVE CONTROL on all three assertions. A gate with only positive controls will happily refuse a run where nothing is wrong."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path)
    for subject in (TWIN_REL, PORT_REL):
        out = _run(subject, root, tmp_path, binder)
        assert out["exit"] == 0, "%s refused a healthy run" % subject.name
        assert "✗" not in out["stderr"], out["stderr"]
        assert (
            "PASS: parent + fork running, distinct binds, no foreign containers\n" in out["stderr"]
        )


def test_the_wildcard_bind_is_the_reason_the_script_exists(tmp_path):
    """renet#60 IS `0.0.0.0:5432`. If this stops firing the script is certifying nothing, whichever subject runs it."""
    root = _fixture(tmp_path)
    binder = _binder(
        tmp_path, rules=_ssh_rule("ss -Hltnp4", {"out": "0.0.0.0:5432\n127.0.1.1:5432\n"})
    )
    for subject in (TWIN_REL, PORT_REL):
        out = _run(subject, root, tmp_path, binder)
        assert out["exit"] == 1, "%s accepted a wildcard bind" % subject.name
        assert "found wildcard bind '0.0.0.0:5432'" in out["stderr"], out["stderr"]
        assert "renet#60 regressed" in out["stderr"]
        # And the run stops THERE: phase 4 must never be reached.
        assert "renet#59" not in out["stderr"], out["stderr"]


def test_the_cleanup_trap_runs_on_every_path_including_the_early_aborts(tmp_path):
    """`trap cleanup EXIT` is the twin's only guarantee that a failed run leaves no repos behind. A port that put the cleanup after the last statement rather than in a `finally` would pass every happy-path comparison."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path, rules=_ssh_rule("ss -Hltnp4", {"out": ""}))
    for subject in (TWIN_REL, PORT_REL):
        out = _run(subject, root, tmp_path, binder)
        assert out["exit"] == 1
        deletes = [line for line in out["calls"] if line.startswith("rdc\trepo\tdelete")]
        # Four: two from the pre-clean in phase 0, two from the EXIT trap.
        assert len(deletes) == 4, "%s ran %d delete(s)" % (subject.name, len(deletes))
        assert out["stderr"].count("Cleanup (best-effort)") == 2, out["stderr"]


def test_the_unbound_array_abort_runs_no_cleanup_whatsoever(tmp_path):
    """THE ONE PATH WITH NO TRAP. `${WORKER_IDS[0]}` is read on line 36 and
    `trap cleanup EXIT` is installed on line 67, so a whitespace-only `VM_WORKERS` dies before any handler exists. A port that installed its `finally` around the whole of `main` would run four `rdc` calls the twin never runs."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path)
    for subject in (TWIN_REL, PORT_REL):
        out = _run(subject, root, tmp_path, binder, env_extra={"VM_WORKERS": "   "})
        assert out["exit"] == 1, "%s exited %r" % (subject.name, out["exit"])
        assert out["calls"] == [], "%s ran %r before dying" % (subject.name, out["calls"])
        assert "WORKER_IDS[0]: unbound variable" in out["stderr"], out["stderr"]
        assert "Cleanup" not in out["stderr"], out["stderr"]


def test_backslashes_in_remote_output_are_the_one_known_divergence(tmp_path):
    """A DELIBERATE, PRE-EXISTING RULING, ASSERTED SO NOBODY "FIXES" IT.

    `common.sh` logs with `echo -e`, which interprets backslash escapes IN THE MESSAGE; `rediacc_ci.log` formats the message as data. That decision is recorded in `rediacc_ci/log.py` and pinned by `tests/test_log.py`. Four of this script's messages interpolate remote output, so the difference is reachable here, and it is asserted from BOTH sides: the twin turns the `\\t` into a
    tab, the port keeps the two characters.

    Nothing else in the file drives a backslash, which is why the parametrized cases above can compare stderr byte for byte.
    """
    root = _fixture(tmp_path)
    binder = _binder(
        tmp_path, rules=_ssh_rule("ss -Hltnp4", {"out": "127.0.1.1:5432\n127.0.2.1:5432\\tX\n"})
    )
    twin = _run(TWIN_REL, root, tmp_path, binder)
    new = _run(PORT_REL, root, tmp_path, binder)

    assert twin["exit"] == new["exit"] == 1, (twin["exit"], new["exit"])
    assert "unexpected bind '127.0.2.1:5432\tX'" in twin["stderr"], repr(twin["stderr"])
    assert "unexpected bind '127.0.2.1:5432\\tX'" in new["stderr"], repr(new["stderr"])
    assert twin["stderr"] != new["stderr"], (
        "the two agree, so this divergence is gone and the test should be deleted"
    )


def test_the_ordered_calls_are_the_same_in_every_run(tmp_path):
    """A CONTROL ON THE NORMALISATION: without `sort` the order of the calls is fixed, run after run, and it is that of the twin."""
    root = _fixture(tmp_path)
    binder = _binder(tmp_path)
    for _ in range(6):
        old = _run(TWIN_REL, root, tmp_path, binder)
        new = _run(PORT_REL, root, tmp_path, binder)
        assert new["calls"] == old["calls"], "the ordered spine diverged"
        assert new["drifting"] == old["drifting"] == ["sort\t-u"], "the drifting multiset diverged"


def test_the_drift_split_removes_only_sort():
    """A CONTROL ON THE CONTROL. If `_split_drifting` removed more it would hide the phase ordering that every case above depends on."""
    sample = ["rdc\tx", "ssh\ty", "sort\t-u", "whoami"]
    ordered, drifting = _split_drifting(sample)
    assert ordered == ["rdc\tx", "ssh\ty", "whoami"], ordered
    assert drifting == ["sort\t-u"], drifting
    # An empty log splits into two empty halves rather than raising.
    assert _split_drifting([]) == ([], [])


def test_the_record_splitter_keeps_multiline_ssh_payloads_whole():
    """Two of the seven remote scripts span many lines, and one of them opens
    with a newline. A splitter that used `splitlines()` would turn one call into
    fourteen records and every call-log comparison would be comparing noise."""
    raw = "rdc\trepo\tup\nssh\t-i\tk\tsudo bash -c '\n  for x; do\n  done\n'\nsort\t-u\n"
    assert _records(raw) == [
        "rdc\trepo\tup",
        "ssh\t-i\tk\tsudo bash -c '\n  for x; do\n  done\n'",
        "sort\t-u",
    ]
    # A payload whose own last character is a newline (PROJECTS_CMD is one) leaves an empty continuation line, and that line is part of the record.
    assert _records("ssh\tpayload\n\nrdc\tx\n") == ["ssh\tpayload\n", "rdc\tx"]


def test_the_mask_does_not_hide_the_message(tmp_path):
    """A CONTROL ON THE MASK. `_mask` collapses the `<$0>: line <n>: ` prefix on both sides; if it were greedier it would hide real divergences and every
    case above would pass for the wrong reason."""
    sample = "/a/b/twin.sh: line 73: rdc: command not found\nkept: line noise\n"
    masked = _mask(sample, pathlib.Path("/nowhere"), pathlib.Path("/nowhere-either"))
    assert masked == "<shell>: rdc: command not found\nkept: line noise\n", masked

    root = _fixture(tmp_path)
    binder = _binder(tmp_path, absent=("rdc",))
    raw = {}
    for subject in (TWIN_REL, PORT_REL):

        def live(subject=subject):
            proc = subprocess.run(
                ["bash" if subject.suffix == ".sh" else "python3", str(root / subject)],
                capture_output=True,
                text=True,
                env={
                    "PATH": binder,
                    "HOME": str(tmp_path / "home"),
                    "USER": "harness-user",
                    "PYTHONDONTWRITEBYTECODE": "1",
                    "PYTHONPATH": str(ROOT / ".ci"),
                },
                cwd=str(tmp_path),
                check=False,
                timeout=600,
            )
            return proc.returncode, proc.stdout, proc.stderr

        if subject == TWIN_REL:
            raw[subject.name] = diff.twin_call(
                str(TWIN_REL), ["raw stderr, no mask"], live, work=(str(tmp_path.resolve()),)
            )[2]
        else:
            raw[subject.name] = live()[2]
    assert raw[TWIN_REL.name] != raw[PORT_REL.name], (
        "the two prefixes are identical, so the mask is unnecessary and should be deleted"
    )
    # The twin's text is the frozen one of a run without `mktemp`, which the port does not call.
    assert "mktemp: command not found" in raw[TWIN_REL.name], raw
    assert "rdc: command not found" in raw[PORT_REL.name], raw


# --------------------------------------------------------------------------- The arithmetic helper, exercised directly. These are the eight shapes the module docstring names as the driven boundary; each was measured against bash 5 on 2026-09-14 and the parametrized cases above drive five of them through both subjects end to end.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("", 0),
        ("   ", 0),
        ("7", 7),
        ("  7  ", 7),
        ("010", 8),
        ("0x1f", 31),
        ("0X1F", 31),
        ("+5", 5),
        ("-3", -3),
        ("0", 0),
    ],
)
def test_arith_reads_the_literals_bash_reads(text, expected):
    assert port.arith(text) == expected


def test_arith_reports_an_unset_name_as_fatal_and_a_bad_shape_as_not_fatal():
    """The two failure modes are NOT interchangeable, and conflating them is the mistake a port makes here: a nounset error kills the shell even from inside an `if` condition, while a syntax error prints and leaves `[[ ]]` false."""
    with pytest.raises(port._ArithError) as unset:
        port.arith("abc")
    assert unset.value.fatal is True
    assert unset.value.message == "abc: unbound variable"

    with pytest.raises(port._ArithError) as unset_first:
        port.arith("abc def")
    assert unset_first.value.message == "abc: unbound variable", (
        "bash evaluates the FIRST token and dies before it sees the second"
    )

    with pytest.raises(port._ArithError) as two_fields:
        port.arith("1 2")
    assert two_fields.value.fatal is False
    assert two_fields.value.message == (
        '[[: 1 2: %s in expression (error token is "2")' % bash_dialect.arith_syntax_error()
    )

    with pytest.raises(port._ArithError) as bad_base:
        port.arith("08")
    assert bad_base.value.fatal is False
    assert bad_base.value.message == '[[: 08: value too great for base (error token is "08")'


def test_a_hung_subject_fails_fast_with_a_named_message(tmp_path, monkeypatch):
    """CONTROL: a subject that never exits becomes a bounded, named failure rather than a 600 s timeout."""
    monkeypatch.setattr(sys.modules[__name__], "SUBJECT_TIMEOUT", 1)
    root = _fixture(tmp_path)
    (root / PORT_REL).write_text("import time\ntime.sleep(300)\n", encoding="utf-8")
    binder = _binder(tmp_path)
    with pytest.raises(pytest.fail.Exception, match="did not finish within 1 s"):
        _live(PORT_REL, root, tmp_path, binder)


def test_the_agent_rm_guard_is_not_the_rm_the_harness_resolves():
    """CONTROL: the shim that recursed on a restricted PATH is off PATH for every test."""
    found = shutil.which("rm")
    assert found is not None
    assert "/.claude/rm-guard/" not in found

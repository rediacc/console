"""`rediacc_ci.ci.initialize` against its bash twin.

NOTHING HERE TOUCHES THE REAL TREE, THE REAL GIT, THE REAL REGISTRY OR THE
NETWORK, and that is not a nicety: the twin writes a token rewrite into the GLOBAL git config, initialises submodules, fetches from an authenticated remote and asks GHCR about three images. Every one of those is faked, and the fakes RECORD their argv so the two sides are compared on what they asked for as well as on what they printed.

HOW BOTH SIDES ARE POINTED AT A FIXTURE. `get_repo_root` (common.sh:205) resolves three directories up from the common.sh THAT WAS SOURCED, so a fixture carrying its own `.ci/scripts/lib/common.sh`, reached through `<fixture>/.ci/scripts/ci/initialize.sh`, sends the twin into the fixture. The port resolves through `paths.repo_root()`, which honours `$REDIACC_CI_ROOT`. The twin
itself is a SYMLINK to the real file -- bash does not resolve symlinks in
`${BASH_SOURCE[0]}` -- so the script under test is the real, unmodified one and a
change to it cannot slip past this file.

EACH SIDE GETS ITS OWN FIXTURE, `old-root` and `new-root`, because both write into it (an `--output` file, the `./true` of DEFECT C, the submodule sentinel a fake creates). Every comparison replaces the side's own root, HOME and call log
with `<root>`, so the two are compared on everything except the one string that
must differ.

THE PATH IS A CLOSED LIST. `<root>/bin` holds the fakes; `<tmp>/minbin` holds symlinks to the real coreutils the twin needs by name, and NOTHING ELSE. That is what makes the "docker is not installed" arm testable on a host that has docker: the arm is the default here, and the one case that needs docker adds the fake explicitly.

WHAT IS NORMALISED. Two of the twin's exits are bash's own diagnostics, which begin `<program>: line <N>:`. The program NAME necessarily differs between a `.sh` and a module, so `strip_prog` replaces that one token; the LINE NUMBERS are compared, because a drifting line number is exactly the silent failure the pins exist to catch.

The K=5 ledger is the ledger (deleted in commit:936280cd35)
(the shadow gate (commit:bf054adcd4)).
"""

from __future__ import annotations

import ast
import importlib
import inspect
import os
import re
import shlex
import shutil
import stat
import subprocess
from typing import TYPE_CHECKING, TypedDict, Unpack

from rediacc_ci.ci import generate_tag
from rediacc_ci.ci import initialize as port
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests.twin_names import as_twin
from rediacc_ci.well_known import GH_ORIGIN, GH_REPO, IMAGE_REGISTRY
from rediacc_ci.well_known import GH_ORIGIN as WK_GH_ORIGIN

GH_HOST = WK_GH_ORIGIN.removeprefix("https://")

if TYPE_CHECKING:
    import pathlib

    import pytest

TWIN = ".ci/scripts/ci/initialize.sh"
# The two bash label readers the twin ran and the port no longer does (it runs their Python ports). Named here, in a test, and nowhere in the port: a non-test string constant naming a `.sh` makes it a live executor to the shell half of `check:ci-gh-retry-reads`.
TWIN_DETECT_BUMP_TYPE = ".ci/scripts/version/detect-bump-type.sh"
TWIN_DISPATCH_RELEASE = ".ci/scripts/ci/dispatch-release.sh"
# `BUMP_TYPE=$(.ci/scripts/version/detect-bump-type.sh --verbose)` in the frozen twin.
TWIN_DETECT_BUMP_TYPE_LINE = 175
# The real bash detector, symlinked into the twin's fixture; the port runs the Python detector in process.
BASH_DETECTOR = ".ci/scripts/ci/detect-pointer-bump.sh"
MODULE = "rediacc_ci.ci.initialize"

_PROG = re.compile(r"^\S+: line ", re.MULTILINE)

# Everything the twin, common.sh and the fakes reach for BY NAME. `git` and `docker` are deliberately absent: those are the fakes' names.
MIN_TOOLS = (
    "python3",
    "bash",
    "dirname",
    "basename",
    "tr",
    "sed",
    "head",
    "grep",
    "cat",
    "rm",
    "mkdir",
    "mktemp",
    "sleep",
    "touch",
    "printf",
    "env",
    "uname",
    "date",
    "wc",
)

FAKE_GIT = """#!/bin/bash
# SIGPIPE IGNORED, BELT AND BRACES. The twin no longer pipes `git tag` into
# `head -1`, which is what used to kill this fake mid-write and surface as the
# SCRIPT exiting 141 -- three cases in CI run 34970782616. Ignoring PIPE here
# means a future caller that reintroduces a short-reading pipe gets a real
# verdict from this fixture instead of a racy 141 that looks like a code
# failure, and it costs nothing: every write below is tiny.
trap '' PIPE
printf 'git %s\\n' "$*" >>"$FAKE_LOG"
case "${1:-}" in
    config) exit "${FAKE_GIT_CONFIG_EXIT:-0}" ;;
    submodule)
        if [[ -n "${FAKE_GIT_SUBMODULE_FAIL:-}" ]]; then
            echo "${FAKE_GIT_SUBMODULE_ERR:-fake git: submodule update refused}" >&2
            exit 1
        fi
        if [[ -n "${FAKE_GIT_SUBMODULE_CREATES:-}" ]]; then
            mkdir -p private/renet/.ci && touch private/renet/.ci/ci.sh private/renet/.git \
                private/renet/Dockerfile private/renet/Dockerfile.native private/renet/build.sh
        fi
        exit 0
        ;;
    fetch)
        if [[ -n "${FAKE_GIT_FETCH_FAIL:-}" ]]; then
            echo "fatal: unable to access '${@: -1}'" >&2
            exit 128
        fi
        exit 0
        ;;
    tag)
        if [[ -n "${FAKE_GIT_TAGS:-}" ]]; then
            printf '%s\\n' ${FAKE_GIT_TAGS}
        fi
        exit "${FAKE_GIT_TAG_EXIT:-0}"
        ;;
    merge-base)
        # detect_bump_type's `merge-base --is-ancestor <tag> HEAD`: the tag is an ancestor, so the detector scans `<tag>..HEAD` through the `log` arm below. `rev-parse` stays unhandled on purpose: the pointer-bump detector calls it, and answering it here would change that detector's path too.
        exit 0
        ;;
    log)
        # `log --format=%H -n <cap> <tag>..HEAD`: exactly one commit in range.
        echo "${FAKE_HEAD_SHA:-1111111111111111111111111111111111111111}"
        ;;
    -C)
        # `generate_tag --submodule`: `git -C <dir> rev-parse --short HEAD`.
        if [[ "${3:-}" == rev-parse && "${4:-}" == --short ]]; then
            if [[ -n "${FAKE_GENERATE_TAG_EXIT:-}" ]]; then
                echo "fake git: refusing" >&2
                exit "${FAKE_GENERATE_TAG_EXIT}"
            fi
            echo "renet-aaaa"
            exit 0
        fi
        echo "fake git: unhandled -C ${2:-} ${3:-}" >&2
        exit 3
        ;;
    rev-parse)
        # `generate_tag --closure`: `git rev-parse HEAD:<path>`. Every other rev-parse stays unhandled on purpose: the pointer-bump detector asks them.
        case "${2:-}" in
            HEAD:*)
                echo "oid-${2#HEAD:}"
                exit 0
                ;;
        esac
        echo "fake git: unhandled subcommand rev-parse" >&2
        exit 3
        ;;
    *)
        echo "fake git: unhandled subcommand ${1:-}" >&2
        exit 3
        ;;
esac
"""

FAKE_DOCKER = """#!/bin/bash
printf 'docker %s\\n' "$*" >>"$FAKE_LOG"
# FAKE_DOCKER_HAVE lists the manifests that exist, as globs: the closure tags are computed, so a test names them by prefix.
for pattern in ${FAKE_DOCKER_HAVE:-}; do
    [[ "${3:-}" == ${pattern} ]] && exit 0
done
exit 1
"""

# The two label reads (`rediacc_ci.version.detect_bump_type` in process, `rediacc_ci.ci.dispatch_release` as a child) both ask `gh api repos/<repo>/commits/<sha>/pulls`; this fake answers them, so the REAL ports run end to end. The detector asks about HEAD (FAKE_HEAD_SHA, via the fake git's rev-parse) and the decider about GITHUB_SHA, so each read gets its own rows. A sha in FAKE_GH_FAIL answers `gh: Server Error (HTTP 502)` every time (a fault that outlasts gh_retry's three attempts); a sha in FAKE_GH_FLAKY answers it ONCE, then serves its rows. Rows are pre-rendered `<number> <labels>`, the shape the caller's own `--jq` produces; applying that expression is each port's own differential's job.
FAKE_GH = """#!/bin/bash
printf 'gh %s %s\\n' "${1:-}" "${2:-}" >>"$FAKE_LOG"
sha="${2#*/commits/}"
sha="${sha%/pulls}"
case " ${FAKE_GH_FAIL:-} " in
    *" $sha "*)
        echo "gh: Server Error (HTTP 502)" >&2
        exit 1
        ;;
esac
case " ${FAKE_GH_FLAKY:-} " in
    *" $sha "*)
        marker="${FAKE_LOG}.flaked-$sha"
        if [[ ! -e "$marker" ]]; then
            : >"$marker"
            echo "gh: Server Error (HTTP 502)" >&2
            exit 1
        fi
        ;;
esac
if [[ "$sha" == "${GITHUB_SHA:-}" ]]; then
    rows="${FAKE_GH_DECIDE_ROWS:-}"
else
    rows="${FAKE_GH_BUMP_ROWS:-}"
fi
if [[ -n "$rows" ]]; then
    printf '%s\\n' "$rows"
fi
"""

# The closure tags hold an ISO-week bucket, so their 12 hex digits change every Monday, and the renet tag's digits hash the fixture's files. They are masked on both sides; everything around them is compared byte for byte.
_CLOSURE_TAG = re.compile(r"\b(web|rdc|renet-aaaa)-[0-9a-f]{12}\b")


def mask_closure_tags(text: str) -> str:
    return _CLOSURE_TAG.sub(r"\1-<hash>", text)


def strip_prog(text: str) -> str:
    return _PROG.sub("<prog>: line ", text)


def assert_scratch(path: pathlib.Path) -> pathlib.Path:
    """Refuse to touch anything that is not a disposable fixture."""
    resolved = path.resolve()
    assert str(resolved) != diff.repo(), "refusing to operate on the checkout"
    assert not str(resolved).startswith(diff.repo() + os.sep), (
        "fixture %s is inside the checkout" % resolved
    )
    return resolved


def executable(path: pathlib.Path, body: str) -> None:
    path.write_text(body, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)


def minbin(tmp_path: pathlib.Path) -> pathlib.Path:
    """A PATH holding exactly MIN_TOOLS, so `command -v docker` can say no."""
    bindir = assert_scratch(tmp_path / "minbin")
    bindir.mkdir(exist_ok=True)
    for tool in MIN_TOOLS:
        real = shutil.which(tool)
        assert real is not None, "the host has no %s, which every case needs" % tool
        link = bindir / tool
        if not link.exists():
            link.symlink_to(real)
    return bindir


class FixtureKwargs(TypedDict, total=False):
    """The knobs `fixture_root` takes, for the callers that forward them."""

    sentinel: bool
    docker: bool


def fixture_root(
    tmp_path: pathlib.Path,
    side: str,
    *,
    sentinel: bool = True,
    docker: bool = False,
) -> pathlib.Path:
    """One side's disposable repository-shaped tree."""
    root = assert_scratch(tmp_path / ("%s-root" % side))
    (root / ".ci/scripts/lib").mkdir(parents=True, exist_ok=True)
    (root / ".ci/scripts/ci").mkdir(parents=True, exist_ok=True)
    (root / ".ci/scripts/version").mkdir(parents=True, exist_ok=True)
    (root / "bin").mkdir(exist_ok=True)
    (root / "home").mkdir(exist_ok=True)

    (root / ".ci/config").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(
        "%s/.ci/config/well-known.env" % diff.repo(), root / ".ci/config/well-known.env"
    )
    shutil.copyfile(
        "%s/.ci/config/well-known.generated.sh" % diff.repo(),
        root / ".ci/config/well-known.generated.sh",
    )
    # Only while the twin exists, i.e. on a re-freeze from bash (PLAN-retire-bash-oracles B3); compare mode never runs it.
    twin = root / TWIN
    if os.path.isfile("%s/%s" % (diff.repo(), TWIN)) and not os.path.lexists(twin):
        twin.symlink_to("%s/%s" % (diff.repo(), TWIN))

    detector = root / BASH_DETECTOR
    if (
        side == "old"
        and os.path.isfile("%s/%s" % (diff.repo(), BASH_DETECTOR))
        and not os.path.lexists(detector)
    ):
        detector.symlink_to("%s/%s" % (diff.repo(), BASH_DETECTOR))

    # The inputs `generate_tag` hashes into the renet tag (the module runs for real; only git is faked).
    for relative in (
        ".github/workflows/ci-build-renet.yml",
        ".github/workflows/ci-build-docker.yml",
        ".ci/rediacc_ci/build/build_renet.py",
    ):
        (root / relative).parent.mkdir(parents=True, exist_ok=True)
        (root / relative).write_text("# %s\n" % relative, encoding="utf-8")

    executable(root / "bin/git", FAKE_GIT)
    executable(root / "bin/gh", FAKE_GH)
    if docker:
        executable(root / "bin/docker", FAKE_DOCKER)

    if sentinel:
        (root / "private/renet/.ci").mkdir(parents=True, exist_ok=True)
        (root / "private/renet/.ci/ci.sh").write_text("", encoding="utf-8")
        (root / "private/renet/.git").write_text("gitdir: elsewhere\n", encoding="utf-8")
        for name in ("Dockerfile", "Dockerfile.native", "build.sh"):
            (root / "private/renet" / name).write_text("seed %s\n" % name, encoding="utf-8")
    return root


def run_both(
    tmp_path: pathlib.Path,
    *args: str,
    env_extra: dict[str, str | None] | None = None,
    output: str | None = None,
    tty: str | None = None,
    timeout: float = 60,
    **fixture_kwargs: Unpack[FixtureKwargs],
) -> tuple[tuple[int, str, str], tuple[int, str, str], dict[str, str | None]]:
    """Build one fixture per side, run both, and normalise the roots away.

    `output` is a path RELATIVE to the fixture root (so both sides name the same thing), or None for no `--output` at all.
    """
    tools = minbin(tmp_path)
    results: dict[str, tuple[int, str, str]] = {}
    files: dict[str, str | None] = {}

    results["old"], frozen = _old_side(
        tmp_path, tools, args, env_extra, output, tty, timeout, fixture_kwargs
    )
    files.update(frozen)
    results["new"], live = run_port(
        tmp_path, tools, args, env_extra, output, tty, timeout, fixture_kwargs
    )
    files.update(live)
    return results["old"], results["new"], files


def run_port(
    tmp_path, tools, args, env_extra, output, tty, timeout, fixture_kwargs
) -> tuple[tuple[int, str, str], dict[str, str | None]]:
    """The port's normalised answer and files, on its own `new-root` fixture."""
    root = fixture_root(tmp_path, "new", **fixture_kwargs)
    call_log = root / "calls.log"
    call_log.write_text("", encoding="utf-8")
    argv = list(args) + (["--output", output] if output is not None else [])
    quoted = " ".join(shlex.quote(a) for a in argv)

    env: dict[str, str | None] = {
        "PATH": "%s:%s" % (root / "bin", tools),
        "HOME": str(root / "home"),
        "FAKE_LOG": str(call_log),
        **(env_extra or {}),
    }
    env["PYTHONPATH"] = "%s/.ci" % diff.repo()
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["REDIACC_CI_ROOT"] = str(root)
    command = "python3 -m %s %s" % (MODULE, quoted)

    result = diff.bash_streams(
        command, env=diff.env_for(**env), cwd=str(root), tty=tty, timeout=timeout
    )

    def scrub(text: str) -> str:
        return mask_closure_tags(text.replace(str(root), "<root>"))

    files: dict[str, str | None] = {"new_calls": scrub(call_log.read_text(encoding="utf-8"))}
    for name in ("output", "true"):
        target = root / (output if name == "output" and output else name)
        files["new_%s" % name] = (
            scrub(target.read_text(encoding="utf-8")) if target.is_file() else None
        )
    return (result[0], scrub(result[1]), scrub(result[2])), files


def _old_side(tmp_path, tools, args, env_extra, output, tty, timeout, fixture_kwargs):
    """The twin's normalised answer and files, from `goldens/twins/ci.initialize.jsonl` (PLAN-retire-bash-oracles B3). The run below happens only on a re-freeze, from the twin or (`--source port`) from the port on the same fixture."""
    cell: dict[str, object] = {}

    def side(which: str):
        def run():
            root = fixture_root(tmp_path, "old", **fixture_kwargs)
            call_log = root / "calls.log"
            call_log.write_text("", encoding="utf-8")
            argv = list(args) + (["--output", output] if output is not None else [])
            quoted = " ".join(shlex.quote(a) for a in argv)
            env: dict[str, str | None] = {
                "PATH": "%s:%s" % (root / "bin", tools),
                "HOME": str(root / "home"),
                "FAKE_LOG": str(call_log),
                **(env_extra or {}),
            }
            if which == "old":
                command = "bash %s %s" % (root / TWIN, quoted)
            else:
                env["PYTHONPATH"] = "%s/.ci" % diff.repo()
                env["PYTHONDONTWRITEBYTECODE"] = "1"
                env["REDIACC_CI_ROOT"] = str(root)
                command = "python3 -m %s %s" % (MODULE, quoted)
            result = diff.bash_streams(
                command,
                env=diff.env_for(**env),
                cwd=str(root),
                tty=tty,
                timeout=timeout,
            )

            def scrub(text: str) -> str:
                return mask_closure_tags(text.replace(str(root), "<root>"))

            cell["calls"] = scrub(call_log.read_text(encoding="utf-8"))
            for name in ("output", "true"):
                target = root / (output if name == "output" and output else name)
                cell[name] = (
                    scrub(target.read_text(encoding="utf-8")) if target.is_file() else diff.ABSENT
                )
            return result[0], scrub(result[1]), scrub(result[2])

        return run

    rc, out, err, got = diff.twin_run(
        TWIN,
        [
            "args=%r" % (list(args),),
            "env=%r" % (sorted((env_extra or {}).items()),),
            "output=%r" % (output,),
            "tty=%s" % tty,
            "fixture=%r" % (sorted(fixture_kwargs.items()),),
        ],
        side("old"),
        port=side("new"),
        extras={n: (lambda n=n: cell[n]) for n in ("calls", "output", "true")},
        work=(str(tmp_path),),
    )
    frozen: dict[str, str | None] = {"old_calls": got["calls"]}
    for name in ("output", "true"):
        frozen["old_%s" % name] = None if got[name] == diff.ABSENT else got[name]
    return (rc, out, err), frozen


SUBMODULE_CALL = "git -C private/renet rev-parse --short HEAD\n"


def closure_calls(closure: str) -> str:
    """The git calls one `--closure` tag makes: every input resolved at HEAD, then the tag list."""
    return (
        "".join("git rev-parse HEAD:%s\n" % path for path in generate_tag.CLOSURE_PATHS[closure])
        + "git tag -l v* --sort=-v:refname\n"
    )


def calls_of(files: dict[str, str | None]) -> str:
    """The frozen call log, which every run records; a missing one is a broken fixture, not an empty log."""
    calls = files["old_calls"]
    assert calls is not None, "the run recorded no call log"
    return calls


def assert_identical(old, new, files) -> None:
    """The port against the twin's frozen answer with the one declared delta applied (`token_delta`, worklist #773eccc5)."""
    old = (old[0], token_delta(old[1]), token_delta(old[2]))
    files = {
        key: token_delta(value) if key.startswith("old_") else value for key, value in files.items()
    }
    assert new[0] == old[0], "exit code: %r vs %r" % (old, new)
    assert as_twin(new[1]) == old[1], "stdout:\n%s\n---\n%s" % (old[1], new[1])
    assert strip_prog(as_twin(new[2])) == strip_prog(old[2]), "stderr:\n%s\n---\n%s" % (
        old[2],
        new[2],
    )
    for key, value in files.items():
        if key.startswith("old_"):
            assert files["new_" + key[4:]] == value, "%s diverged:\n%r\n---\n%r" % (
                key[4:],
                value,
                files["new_" + key[4:]],
            )


PAT_ENV = {"GITHUB_PAT": "s3cr3t-app-token", "GITHUB_REPOSITORY": GH_REPO}


# --------------------------------------------------------------------------- Step 1 and step 2: the arms that never reach a sibling ---------------------------------------------------------------------------


def test_a_missing_token_is_four_lines_and_exit_one(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(tmp_path, env_extra={"GITHUB_PAT": None})
    assert old[0] == 1
    assert old[1] == ""
    assert old[2] == (
        "→ Validating required secrets...\n"
        "✗ ERROR: GITHUB_PAT is required but not set\n"
        "✗ This repository requires private submodule access.\n"
        "✗ Configure the GH_PAT secret in: Settings > Secrets and variables > Actions\n"
        "✗ Required scopes: repo, write:packages\n"
    )
    assert files["old_calls"] == "", "nothing may be executed before the token is checked"
    assert_identical(old, new, files)


def test_an_empty_token_is_refused_exactly_like_an_absent_one(
    tmp_path: pathlib.Path,
) -> None:
    """`[[ -z "${GITHUB_PAT:-}" ]]` does not distinguish the two."""
    old, new, files = run_both(tmp_path, env_extra={"GITHUB_PAT": ""})
    assert old[0] == 1
    assert "ERROR: GITHUB_PAT is required but not set" in old[2]
    assert_identical(old, new, files)


def test_check_only_stops_after_two_outputs(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(tmp_path, "--check-only", env_extra=dict(PAT_ENV))
    assert old[0] == 0
    assert old[1] == "is_bot=false\npointer_bump_only=false\n"
    assert old[2].endswith("✓ Check-only mode, skipping submodule and tag generation\n")
    assert files["old_calls"] == ""
    assert_identical(old, new, files)


def test_a_bot_push_stops_before_the_submodules(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "push",
            "COMMIT_AUTHOR": "github-actions[bot]",
        },
    )
    assert old[0] == 0
    assert old[1] == "is_bot=true\npointer_bump_only=false\n"
    assert "✓ Commit from bot: github-actions[bot] - downstream jobs will be skipped" in old[2]
    assert files["old_calls"] == ""
    assert_identical(old, new, files)


def test_dependabot_is_the_other_bot(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "push", "COMMIT_AUTHOR": "dependabot[bot]"},
    )
    assert old[1].startswith("is_bot=true\n")
    assert_identical(old, new, files)
    assert port.BOT_AUTHORS == ("github-actions[bot]", "dependabot[bot]")


def test_a_human_push_is_not_a_bot(tmp_path: pathlib.Path) -> None:
    """The negative control. Without it the bot arm would pass by flagging everyone."""
    old, new, files = run_both(
        tmp_path,
        "--check-only",
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "push", "COMMIT_AUTHOR": "a-human"},
    )
    assert old[1].startswith("is_bot=false\n")
    assert "✓ Commit author: a-human" in old[2]
    assert_identical(old, new, files)


def test_a_bot_author_on_a_pull_request_is_not_a_bot(tmp_path: pathlib.Path) -> None:
    """`$EVENT_NAME == push` guards the whole test, so only pushes can be skipped."""
    old, new, files = run_both(
        tmp_path,
        "--check-only",
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "COMMIT_AUTHOR": "github-actions[bot]",
        },
    )
    assert old[1].startswith("is_bot=false\n")
    assert "✓ Non-push event or no author info, running CI normally" in old[2]
    assert_identical(old, new, files)


def test_is_bot_commit_is_pure_and_covers_its_three_arms() -> None:
    assert port.is_bot_commit("push", "dependabot[bot]")[0] == "true"
    assert port.is_bot_commit("push", "someone")[0] == "false"
    assert port.is_bot_commit("push", "someone")[1] == "Commit author: someone"
    assert port.is_bot_commit("pull_request", "dependabot[bot]")[0] == "false"
    assert port.is_bot_commit("push", "")[1].startswith("Non-push event")


# --------------------------------------------------------------------------- write_output, and DEFECT C ---------------------------------------------------------------------------


def test_the_output_file_gets_every_key_stdout_gets(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path, "--check-only", output="outputs.txt", env_extra=dict(PAT_ENV)
    )
    assert old[0] == 0
    assert files["old_output"] == "is_bot=false\npointer_bump_only=false\n"
    assert files["old_output"] == old[1]
    assert_identical(old, new, files)


def test_defect_c_output_with_no_value_writes_a_file_called_true(
    tmp_path: pathlib.Path,
) -> None:
    """`parse_args` turns a valueless flag into the STRING `true`, and nothing checks it."""
    old, new, files = run_both(tmp_path, "--check-only", "--output", env_extra=dict(PAT_ENV))
    assert old[0] == 0, "the twin's DEFECT C changed; re-read the module docstring"
    assert files["old_true"] == "is_bot=false\npointer_bump_only=false\n", (
        "the outputs must land in a file literally called `true`"
    )
    assert_identical(old, new, files)
    assert port.EMPTY_OUTPUT_FLAG_WRITES_TRUE == "true"


def test_an_unwritable_output_file_dies_before_the_key_reaches_stdout(
    tmp_path: pathlib.Path,
) -> None:
    """The file write comes FIRST in write_output, so the key is lost from both."""
    old, new, files = run_both(
        tmp_path, "--check-only", output="no-such-dir/outputs.txt", env_extra=dict(PAT_ENV)
    )
    assert old[0] == 1
    assert old[1] == "", "not one key may reach stdout when the file cannot be opened"
    assert strip_prog(old[2]).endswith(
        "<prog>: line 43: no-such-dir/outputs.txt: No such file or directory\n"
    )
    assert_identical(old, new, files)
    assert port.WRITE_OUTPUT_LINE == 43


def test_an_argument_that_is_not_a_shell_identifier_is_printfs_own_refusal(
    tmp_path: pathlib.Path,
) -> None:
    """`printf -v ARG_A.B` fails with status 2, and `set -e` takes the script.

    The PREFIX differs by construction (bash names the sourced common.sh, the port has no such file), so the prefix is normalised away and the twin's line number is asserted separately -- that is the half that can drift.
    """
    old, new, files = run_both(tmp_path, "--a.b=1", env_extra=dict(PAT_ENV))
    assert old[0] == 2
    assert old[2].endswith("line 351: printf: `ARG_A.B': not a valid identifier\n")
    assert new[0] == 2
    assert new[2] == "printf: `ARG_A.B': not a valid identifier\n"
    assert files["old_calls"] == ""
    assert files["new_calls"] == ""


# --------------------------------------------------------------------------- The full run ---------------------------------------------------------------------------

# The commit the fake git's `log <tag>..HEAD` names (the bump detector's one lookup) and the merged commit the release decider asks about. Different on purpose, so the fake gh can answer each read on its own.
HEAD_SHA = "1111111111111111111111111111111111111111"
MERGE_SHA = "2222222222222222222222222222222222222222"

PUSH_MAIN = {
    **PAT_ENV,
    "GITHUB_EVENT_NAME": "push",
    "GITHUB_REF": "refs/heads/main",
    "COMMIT_AUTHOR": "a-human",
    "FAKE_GIT_TAGS": "v1.2.3 v1.0.0",
    "GH_TOKEN": "fake-gh-token",
    "GITHUB_SHA": MERGE_SHA,
}

# What each label read is asked, as the call log records it.
BUMP_CALLS = (
    "git tag -l v* --sort=-v:refname\n"
    "git merge-base --is-ancestor v1.2.3 HEAD\n"
    "git log --format=%%H -n 50 v1.2.3..HEAD\n"
    "gh api repos/%s/commits/%s/pulls\n" % (GH_REPO, HEAD_SHA)
)
DECIDE_CALL = "gh api repos/%s/commits/%s/pulls\n" % (GH_REPO, MERGE_SHA)
TOKEN_INCLUDE_PATH = "<root>/home/" + port.TOKEN_INCLUDE
TOKEN_CONFIG_CALL = "git config --global --replace-all --fixed-value include.path %s %s\n" % (
    TOKEN_INCLUDE_PATH,
    TOKEN_INCLUDE_PATH,
)

# RULE T, worklist #773eccc5: the one delta the port declares against the twin's frozen answer. The twin handed GITHUB_PAT to two children on argv: `git config --global url.https://x-access-token:<pat>@github.com/.insteadOf https://github.com/` and the `git fetch` URL (and its redacted echo on stderr). The port writes the rewrite into a 0600 include file and fetches from the bare remote. The golden keeps the TWIN's bytes; `token_delta` maps exactly those two shapes onto the port's before `assert_identical` compares, so every other byte is still the twin's, and `test_delta_773eccc5_the_token_leaves_argv` proves the recording still carries the credential (a re-record from the port would fail it).
TWIN_TOKEN_CONFIG = re.compile(
    r"^git config --global url\.https://x-access-token:[^@\s]+@%s/\.insteadOf %s/\n"
    % (re.escape(GH_HOST), re.escape(GH_ORIGIN)),
    re.MULTILINE,
)
TWIN_TOKEN_URL = re.compile(r"https://x-access-token:[^@\s]+@%s/" % re.escape(GH_HOST))


def token_delta(text: str | None) -> str | None:
    """The twin's answer with the 773eccc5 delta applied: the credentialed config line becomes the include call, a credentialed URL the bare one."""
    if text is None:
        return None
    text = TWIN_TOKEN_CONFIG.sub(lambda _m: TOKEN_CONFIG_CALL, text)
    return TWIN_TOKEN_URL.sub(GH_ORIGIN + "/", text)


def test_the_token_reaches_no_child_argv(tmp_path: pathlib.Path) -> None:
    """Worklist #773eccc5. Every argv the port hands a child is readable through `ps` and `/proc/<pid>/cmdline` for the child's lifetime, so GITHUB_PAT may appear in none of them: not in `git config`, not in the `git fetch` URL. The credential lives in a 0600 include file under HOME, and reaches git only through the global config that names it."""
    result, files = run_port(
        tmp_path,
        minbin(tmp_path),
        (),
        {**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "571 feature", "FAKE_DOCKER_HAVE": ""},
        "outputs.txt",
        None,
        60,
        {"docker": True},
    )
    assert result[0] == 0, result
    calls = files["new_calls"]
    assert calls is not None
    assert "git fetch" in calls, "the run never reached the fetch"
    assert "git config" in calls, "the run never wrote the token rewrite"
    assert PAT_ENV["GITHUB_PAT"] not in calls, "the token reached a child argv:\n%s" % calls
    assert PAT_ENV["GITHUB_PAT"] not in result[1] + result[2]
    include = tmp_path / "new-root" / "home" / port.TOKEN_INCLUDE
    assert stat.S_IMODE(include.stat().st_mode) == 0o600
    assert include.read_text(encoding="utf-8") == port.token_section(PAT_ENV["GITHUB_PAT"])


def assert_delta_773eccc5(files: dict[str, str | None]) -> None:
    """INTENTIONAL DELTA (Rule T), worklist #773eccc5, review a98fe53d.4. Both halves, on a run that reaches the config call and the fetch:

    * the RECORDING is still the twin's: its call log carries the credential in the config key and in the fetch URL. A golden re-recorded from the port would carry neither, and this assertion is what catches that silent re-baseline;
    * the PORT's call log carries the token nowhere, and equals the recording with `token_delta` applied, so the delta is the whole difference.
    """
    twin_calls = calls_of(files)
    port_calls = files["new_calls"] or ""
    assert TWIN_TOKEN_CONFIG.search(twin_calls), "the recording lost the twin's config call"
    # Two: the config key and the fetch URL.
    assert len(TWIN_TOKEN_URL.findall(twin_calls)) == 2, "the recording lost the twin's fetch URL"
    assert PAT_ENV["GITHUB_PAT"] not in port_calls
    assert TOKEN_CONFIG_CALL in port_calls
    assert token_delta(twin_calls) == port_calls
    assert token_delta(twin_calls) != twin_calls, "the delta changed nothing; it is not a delta"


def test_the_token_section_is_the_insteadof_rewrite_and_refuses_a_newline() -> None:
    assert port.token_section("tok") == (
        '[url "https://x-access-token:tok@%s/"]\n\tinsteadOf = %s/\n' % (GH_HOST, GH_ORIGIN)
    )
    assert port.token_section('a"b\\c').startswith('[url "https://x-access-token:a\\"b\\\\c@')
    for bad in ("a\nb", "a\0b"):
        try:
            port.token_section(bad)
        except ValueError:
            continue
        raise AssertionError("a token carrying %r was written" % bad)


def _install_in(home: pathlib.Path, monkeypatch, pat: str = "tok") -> tuple[int, list[list[str]]]:
    """`install_token_rewrite` with HOME at `home` and git recorded instead of run."""
    calls: list[list[str]] = []

    def record(argv: list[str], *_a: object, **_k: object) -> int:
        calls.append(argv)
        return 0

    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setattr(port, "run_inherit", record)
    return port.install_token_rewrite(pat), calls


def test_a_symlink_planted_at_the_include_is_replaced_never_followed(
    tmp_path: pathlib.Path, monkeypatch
) -> None:
    """Review a98fe53d.1. A link planted where the include goes must not carry the token into its target, and no mode change may reach that target."""
    home = tmp_path / "home"
    include = home / port.TOKEN_INCLUDE
    include.parent.mkdir(parents=True, mode=0o700)
    victim = tmp_path / "victim"
    victim.write_text("untouched\n", encoding="utf-8")
    victim.chmod(0o644)
    include.symlink_to(victim)
    status, calls = _install_in(home, monkeypatch, "s3cr3t")
    assert status == 0
    assert victim.read_text(encoding="utf-8") == "untouched\n", "the token went through the link"
    assert stat.S_IMODE(victim.stat().st_mode) == 0o644, "the link's target was re-moded"
    assert not include.is_symlink()
    assert stat.S_IMODE(include.stat().st_mode) == 0o600
    assert include.read_text(encoding="utf-8") == port.token_section("s3cr3t")
    assert [p.name for p in include.parent.iterdir()] == [include.name], "a temp file was left"
    assert calls, "git was never told to include the file"
    assert calls[0][-1] == str(include)


def test_a_symlinked_include_directory_is_refused(
    tmp_path: pathlib.Path, monkeypatch, capsys
) -> None:
    """Review a98fe53d.1. The directory itself pointing elsewhere is refused before a byte is written, and git is never told to include anything."""
    home = tmp_path / "home"
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    link = home / port.TOKEN_INCLUDE
    link.parent.parent.mkdir(parents=True)
    link.parent.symlink_to(elsewhere)
    status, calls = _install_in(home, monkeypatch)
    assert status == 1
    assert calls == []
    assert list(elsewhere.iterdir()) == []
    assert "cannot write the token include" in capsys.readouterr().err


def test_an_unwritable_home_is_a_failed_step_not_a_traceback(
    tmp_path: pathlib.Path, monkeypatch, capsys
) -> None:
    """Review a98fe53d.2. HOME under a regular file cannot hold the include: the step fails with status 1 and one log line, where the twin's failing `git config` also ended the run non-zero."""
    blocker = tmp_path / "a-file"
    blocker.write_text("", encoding="utf-8")
    status, calls = _install_in(blocker / "home", monkeypatch)
    assert status == 1
    assert calls == []
    err = capsys.readouterr().err
    assert "cannot write the token include" in err
    assert "Traceback" not in err


def test_a_short_write_is_resumed_until_every_byte_is_down(
    tmp_path: pathlib.Path, monkeypatch
) -> None:
    """Review a98fe53d.3. An `os.write` that takes three bytes at a time still leaves the whole section in the include."""
    real_write = os.write
    sizes: list[int] = []

    def short_write(fd: int, data) -> int:
        sizes.append(real_write(fd, bytes(data[:3])))
        return sizes[-1]

    monkeypatch.setattr(port.os, "write", short_write)
    home = tmp_path / "home"
    status, _calls = _install_in(home, monkeypatch, "a-longer-token")
    monkeypatch.undo()
    assert status == 0
    expected = port.token_section("a-longer-token")
    assert len(sizes) > 1, "the fake never shortened a write"
    assert (home / port.TOKEN_INCLUDE).read_text(encoding="utf-8") == expected


def test_the_whole_push_to_main_run_agrees_line_for_line(tmp_path: pathlib.Path) -> None:
    """Every step, every sibling, every output, and the call log as well."""
    old, new, files = run_both(
        tmp_path,
        output="outputs.txt",
        env_extra={**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "571 feature", "FAKE_DOCKER_HAVE": ""},
        docker=True,
    )
    assert old[0] == 0
    assert old[1].split("\n") == [
        "is_bot=false",
        "pointer_bump_only=false",
        "pointer_bump_only=false",
        "baseline_sha=",
        "renet_tag=renet-aaaa-<hash>",
        "web_tag=web-<hash>",
        "rdc_tag=rdc-<hash>",
        "image_tag=renet-aaaa-<hash>",
        "bump_type=patch",
        "next_version=1.2.4",
        "renet_tag=renet-aaaa-<hash>-1.2.4",
        "web_tag=web-<hash>-1.2.4",
        "rdc_tag=rdc-<hash>-1.2.4",
        "image_tag=renet-aaaa-<hash>-1.2.4",
        "renet_exists=false",
        "web_exists=false",
        "rdc_exists=false",
        "",
    ]
    assert files["old_calls"] == (
        (
            "git config --global "
            "url.https://x-access-token:s3cr3t-app-token@" + GH_HOST + "/.insteadOf "
        )
        + GH_ORIGIN
        + "/\n"
        + SUBMODULE_CALL
        + closure_calls("web")
        + closure_calls("rdc")
        + BUMP_CALLS
        + DECIDE_CALL
        + "git fetch --tags --force --no-recurse-submodules "
        + ("https://x-access-token:s3cr3t-app-token@" + GH_HOST + "/")
        + GH_REPO
        + ".git\n"
        + "git tag -l v* --sort=-v:refname\n" * 3
        + "docker manifest inspect "
        + IMAGE_REGISTRY
        + "/renet:renet-aaaa-<hash>-1.2.4\n"
        + "docker manifest inspect "
        + IMAGE_REGISTRY
        + "/server:web-<hash>-1.2.4\n"
        + "docker manifest inspect "
        + IMAGE_REGISTRY
        + "/rdc:rdc-<hash>-1.2.4\n"
    )
    assert_delta_773eccc5(files)
    assert_identical(old, new, files)


def test_defect_b_the_versioned_tag_line_joins_with_a_bare_comma(
    tmp_path: pathlib.Path,
) -> None:
    """`IFS=', '` with `${array[*]}` uses only the FIRST character."""
    old, new, files = run_both(tmp_path, env_extra=PUSH_MAIN, docker=True)
    assert (
        "✓ Push event: versioned tags - "
        "RENET: renet-aaaa-<hash>-1.2.4,WEB: web-<hash>-1.2.4,RDC: rdc-<hash>-1.2.4\n"
    ) in old[2], "the twin's DEFECT B changed; re-read the module docstring"
    assert ", WEB" not in old[2]
    assert_identical(old, new, files)
    assert port.LOG_PARTS_SEPARATOR == ","


def test_a_pull_request_run_skips_the_release_decision_and_the_versioning(
    tmp_path: pathlib.Path,
) -> None:
    """The negative control for both push-only blocks, in one run."""
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "pull_request", "FAKE_GIT_TAGS": "v1.2.3"},
        docker=True,
    )
    assert old[0] == 0
    assert DECIDE_CALL not in calls_of(files)
    assert "Deciding whether this commit earns a release" not in old[2]
    assert "Push event: versioned tags" not in old[2]
    assert old[1].endswith("renet_exists=false\nweb_exists=false\nrdc_exists=false\n")
    assert "image_tag=renet-aaaa-<hash>\n" in old[1]
    assert "-1.2.4" not in old[1], "only a push event versions the tags"
    assert_identical(old, new, files)


def test_an_existing_image_reports_true(tmp_path: pathlib.Path) -> None:
    """The other half of step 7: `docker manifest inspect` succeeding."""
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_TAGS": "v1.2.3",
            "FAKE_DOCKER_HAVE": (IMAGE_REGISTRY + "/server:web-*"),
        },
        docker=True,
    )
    assert "web_exists=true" in old[1]
    assert "renet_exists=false" in old[1]
    assert "✓ web:web-<hash> exists=true" in old[2]
    assert_identical(old, new, files)


def test_defect_d_a_missing_docker_reports_the_images_as_absent(
    tmp_path: pathlib.Path,
) -> None:
    """ "Could not ask" and "not there" produce the same three lines."""
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "pull_request", "FAKE_GIT_TAGS": "v1.2.3"},
        docker=False,
    )
    assert old[0] == 0
    assert "renet_exists=false\nweb_exists=false\nrdc_exists=false\n" in old[1]
    assert "docker manifest" not in files["old_calls"]
    assert "docker" not in old[2], "nothing says the probe could not be made"
    assert_identical(old, new, files)


# --------------------------------------------------------------------------- Step 3 and step 4 ---------------------------------------------------------------------------


def test_check_only_never_reaches_the_submodule_step(tmp_path: pathlib.Path) -> None:
    """The negative control for step 3: the early exit is above it."""
    old, new, files = run_both(tmp_path, "--check-only", env_extra=dict(PAT_ENV))
    assert "Submodules" not in old[2]
    assert_identical(old, new, files)


def test_submodule_init_runs_when_the_sentinel_is_missing(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_TAGS": "v1.2.3",
            "FAKE_GIT_SUBMODULE_CREATES": "1",
        },
        sentinel=False,
    )
    assert old[0] == 0
    assert "✓ Submodules initialized successfully" in old[2]
    assert "git submodule update --init --recursive private/" in files["old_calls"]
    assert_identical(old, new, files)


def test_real_git_passes_over_a_submodule_the_global_config_skips(tmp_path: pathlib.Path) -> None:
    """`ci.yml` sets `submodule.private/ai-lab.update none` globally because its App token cannot read that repository. The module names the parent directory (`private/`), so the setting is proven with the real git and the module's own argv, against a remote that is gone."""
    call = next(
        node
        for node in ast.walk(ast.parse(inspect.getsource(port)))
        if isinstance(node, ast.List)
        and [getattr(e, "value", None) for e in node.elts][:3] == ["git", "submodule", "update"]
    )
    argv = ast.literal_eval(call)
    env = {
        **{k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
        "GIT_CONFIG_GLOBAL": str(tmp_path / "gitconfig"),
        "GIT_CONFIG_NOSYSTEM": "1",
    }

    def git(cwd: pathlib.Path, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["git", *args], cwd=cwd, env=env, capture_output=True, text=True, check=False
        )

    def must(cwd: pathlib.Path, *args: str) -> None:
        result = git(cwd, *args)
        assert result.returncode == 0, result.stderr

    for key, value in (
        ("user.email", "t@example.com"),
        ("user.name", "t"),
        ("protocol.file.allow", "always"),
    ):
        must(tmp_path, "config", "--global", key, value)
    for name in ("renet", "ai-lab", "super"):
        must(tmp_path, "init", "-q", name)
    for name in ("renet", "ai-lab"):
        (tmp_path / name / "f").write_text(name)
        must(tmp_path / name, "add", "f")
        must(tmp_path / name, "commit", "-q", "-m", "one")
        must(
            tmp_path / "super",
            "submodule",
            "add",
            "-q",
            str(tmp_path / name),
            "private/%s" % name,
        )
    must(tmp_path / "super", "commit", "-q", "-m", "two")
    (tmp_path / "ai-lab").rename(tmp_path / "gone")

    must(tmp_path, "clone", "-q", "super", "plain")
    refused = git(tmp_path / "plain", *argv[1:])
    assert refused.returncode != 0
    assert "private/ai-lab" in refused.stderr

    must(tmp_path, "config", "--global", "submodule.private/ai-lab.update", "none")
    must(tmp_path, "clone", "-q", "super", "skipping")
    admitted = git(tmp_path / "skipping", *argv[1:])
    assert admitted.returncode == 0, admitted.stderr
    assert (tmp_path / "skipping/private/renet/f").is_file()
    assert not (tmp_path / "skipping/private/ai-lab/f").exists()


def test_a_failing_submodule_update_stops_the_run(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "FAKE_GIT_SUBMODULE_FAIL": "1"},
        sentinel=False,
    )
    assert new[0] == 1
    assert "✗ Failed to initialize submodules\n" in new[2]
    # Intentional change against the twin (Rule T): git's own message reaches the log, after the error line.
    assert new[2].endswith("fake git: submodule update refused\n")
    assert "s3cr3t-app-token" not in new[1] + new[2]
    assert_identical(old, new, files)


def test_a_token_in_a_failing_submodule_update_is_redacted(tmp_path: pathlib.Path) -> None:
    """git echoes remotes in its errors; the credentialed URL must never reach the log."""
    _old, new, _files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "FAKE_GIT_SUBMODULE_FAIL": "1",
            "FAKE_GIT_SUBMODULE_ERR": "fatal: unable to access https://x-access-token:s3cr3t-app-token@github.com/o/r/",
        },
        sentinel=False,
    )
    assert new[0] == 1
    assert "s3cr3t-app-token" not in new[1] + new[2]
    assert "x-access-token:***@github.com/o/r/" in new[2]


def test_a_submodule_update_that_lies_about_success_is_caught(
    tmp_path: pathlib.Path,
) -> None:
    """Exit 0 without the sentinel: the second check is what makes the first honest."""
    old, new, files = run_both(tmp_path, env_extra=dict(PAT_ENV), sentinel=False)
    assert old[0] == 1
    assert old[2].endswith("✗ Submodule initialization incomplete\n")
    assert_identical(old, new, files)


def test_a_failing_pointer_bump_detector_degrades_to_a_full_run(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Fail-safe by design: a warning, a re-assertion of false, and the run continues.

    The detector is in process, so the failure is injected where the port calls it. Fails on any port that lets the detector's status end the run.
    """
    out = tmp_path / "outputs.txt"
    seen: list[list[str]] = []

    def failing(argv: list[str]) -> int:
        seen.append(argv)
        return 7

    monkeypatch.setattr(port.detect_pointer_bump, "main", failing)
    # Hermetic: the bump detector would otherwise read GITHUB_REPOSITORY and GH_TOKEN from the test's own environment and ask the real API.
    monkeypatch.setattr(port.detect_bump_type.Detector, "run", lambda _self: "patch")
    monkeypatch.setenv("GITHUB_PAT", "x")
    monkeypatch.setenv("GITHUB_EVENT_NAME", "pull_request")
    monkeypatch.setattr(port, "SUBMODULE_SENTINEL", str(tmp_path / "sentinel"))
    (tmp_path / "sentinel").write_text("", encoding="utf-8")
    monkeypatch.setattr(port, "run_capture", lambda _argv, _line: (0, "x-1"))
    monkeypatch.setattr(port, "run_inherit", lambda *_a, **_k: 0)
    monkeypatch.setattr(port.common, "repo_root", lambda: tmp_path)
    port.run("false", str(out))
    assert seen == [["--output", str(out)]]
    assert "rediacc_ci.ci.detect_pointer_bump errored; running full CI" in capsys.readouterr().err
    assert out.read_text(encoding="utf-8").count("pointer_bump_only=false") == 2


def test_the_output_path_is_forwarded_to_the_detector_as_one_word(
    tmp_path: pathlib.Path,
) -> None:
    """`${OUTPUT_FILE:+--output "$OUTPUT_FILE"}` unquoted: the inner quotes hold."""
    old, new, files = run_both(
        tmp_path,
        output="a file with spaces.txt",
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "pull_request", "FAKE_GIT_TAGS": "v1.2.3"},
    )
    assert files["old_output"] is not None, "the detector must write to the one-word path"
    assert_identical(old, new, files)


# --------------------------------------------------------------------------- Step 5 and step 6 ---------------------------------------------------------------------------


def test_a_failing_tag_generator_takes_its_exit_status_with_it(
    tmp_path: pathlib.Path,
) -> None:
    """`RENET_TAG=$(...)` under `set -e`: the assignment IS the failure."""
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "FAKE_GENERATE_TAG_EXIT": "4"},
    )
    assert old[0] == 4
    assert "renet_tag=" not in old[1]
    assert old[2].endswith("fake git: refusing\n")
    assert files["old_calls"].count("rev-parse --short") == 1, "it must stop at the first one"
    assert "HEAD:" not in files["old_calls"], "no closure tag may follow a refused renet tag"
    assert_identical(old, new, files)


def test_a_skip_decision_writes_skip_release(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path, env_extra={**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "570 bump-none"}, docker=False
    )
    assert "skip_release=true\n" in old[1]
    assert "✓ Release decision: decision: skip" in old[2]
    assert_identical(old, new, files)


def test_a_decider_with_no_verdict_refuses_rather_than_releasing(tmp_path: pathlib.Path) -> None:
    """The twin's `|| true` released on a decider that answered nothing (Rule T, intentional delta).

    Driven through the real decider: with GITHUB_SHA unset it exits 1 naming the variable. The run stops before any version is computed, and the decider's own words reach the log instead of being filtered away.
    """
    old, new, files = run_both(tmp_path, env_extra={**PUSH_MAIN, "GITHUB_SHA": None})
    assert old[0] == 1
    assert "skip_release" not in old[1]
    assert "next_version" not in old[1]
    assert "gave no verdict (exit 1); refusing to release or skip" in old[2]
    assert "Required environment variable 'GITHUB_SHA' is not set" in old[2]
    assert "git fetch" not in calls_of(files), "no version may follow a refused decision"
    assert_identical(old, new, files)


def test_a_retried_out_5xx_on_the_release_read_refuses(tmp_path: pathlib.Path) -> None:
    """PLAN-gh-retry G3 carried through step 6b. The twin released here: one 5xx took dispatch-release.sh's fail-open branch, so a PR labelled bump-none shipped.

    Costs gh_retry's real 5 s + 15 s backoff inside the decider child.
    """
    old, new, files = run_both(
        tmp_path,
        env_extra={**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "570 bump-none", "FAKE_GH_FAIL": MERGE_SHA},
        timeout=120,
    )
    assert old[0] == 1
    assert "skip_release" not in old[1]
    assert "decision" not in old[1]
    assert "refusing to decide the release on an unknown label set" in old[2]
    assert "refusing to release or skip on an unknown label set" in old[2]
    assert "<undecided, will release>" not in old[2]
    assert "git fetch" not in calls_of(files)
    assert_identical(old, new, files)


def test_a_retried_out_5xx_on_the_bump_read_refuses(tmp_path: pathlib.Path) -> None:
    """PLAN-gh-retry G2 carried through step 6. The twin skipped the unreadable commit, so its bump-minor read as patch.

    Costs gh_retry's real 5 s + 15 s backoff, in process.
    """
    old, new, files = run_both(
        tmp_path,
        env_extra={**PUSH_MAIN, "FAKE_GH_BUMP_ROWS": "601 bump-minor", "FAKE_GH_FAIL": HEAD_SHA},
        timeout=120,
    )
    assert old[0] == 1
    assert "bump_type" not in old[1]
    assert "refusing to compute a version from a partial label scan" in old[2]
    assert DECIDE_CALL not in calls_of(files), "the decision must not run on a refused bump"
    assert calls_of(files).count(BUMP_CALLS.rsplit("\n", 2)[-2]) == 3, "three attempts"
    assert_identical(old, new, files)


def test_one_5xx_on_each_read_is_retried_to_the_right_answer(tmp_path: pathlib.Path) -> None:
    """The green counterpart of the two refusals: a single 502 per read is retried, so the bump-minor reads as minor and the bump-none skips, on BOTH sides (the twin and the port each call the retried Python ports since 056fe87b6). Before that cutover the bash detect-bump-type.sh and dispatch-release.sh answered patch and released on this same fake."""
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PUSH_MAIN,
            "FAKE_GH_BUMP_ROWS": "601 bump-minor",
            "FAKE_GH_DECIDE_ROWS": "570 bump-none",
            "FAKE_GH_FLAKY": "%s %s" % (HEAD_SHA, MERGE_SHA),
        },
        timeout=120,
    )
    assert old[0] == 0
    assert "bump_type=minor\n" in old[1]
    assert "skip_release=true\n" in old[1]
    assert calls_of(files).count(DECIDE_CALL) == 2, "one failed attempt, one answered"
    assert_identical(old, new, files)


def test_a_stable_release_writes_publish_stable(tmp_path: pathlib.Path) -> None:
    """The `release` label (operator ruling 2026-09-30): edge AND stable, skipping the soak."""
    stable = "publish_stable: true (#591)"
    old, new, files = run_both(
        tmp_path, env_extra={**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "591 release"}, docker=False
    )
    notice = (
        "::notice title=Release to stable::%s: this release publishes to edge AND "
        "stable, skipping the 7-day soak.\n" % stable
    )
    assert notice + "publish_stable=true\n" in old[1]
    assert "✓ Release channel: edge AND stable (%s)\n" % stable in old[2]
    assert old[0] == 0
    assert_identical(old, new, files)


def test_a_stable_label_on_a_skipped_pr_is_ignored(tmp_path: pathlib.Path) -> None:
    """Skip wins: a PR carrying both `release` and `bump-none` earns no release, so nothing goes to stable."""
    old, new, files = run_both(
        tmp_path,
        env_extra={**PUSH_MAIN, "FAKE_GH_DECIDE_ROWS": "591 release,bump-none"},
        docker=False,
    )
    assert "skip_release=true\n" in old[1]
    assert "publish_stable" not in old[1]
    assert_identical(old, new, files)


def test_the_deciders_streams_and_github_output_stay_out_of_the_step(
    tmp_path: pathlib.Path,
) -> None:
    """The decider's logs and notices are filtered, never printed, and it writes no `$GITHUB_OUTPUT`.

    A skip is the verdict the decider would append to `$GITHUB_OUTPUT` itself, so a relative GITHUB_OUTPUT that reached the child would appear in the fixture root; it must not.
    """
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PUSH_MAIN,
            "FAKE_GH_DECIDE_ROWS": "570 bump-none",
            "GITHUB_OUTPUT": "child-github-output.txt",
        },
    )
    assert "release SKIPPED" not in old[2], "the decider's log must be filtered"
    assert "::notice title=Release skipped" not in old[1], "the decider's notice must be filtered"
    assert "skip_release=true\n" in old[1]
    assert DECIDE_CALL in calls_of(files)
    assert not (tmp_path / "new-root" / "child-github-output.txt").exists()
    assert_identical(old, new, files)


# --------------------------------------------------------------------------- The tag fetch: the block `test_gate_releaseversion_tag_fetch.py` also guards ---------------------------------------------------------------------------


def test_defect_a_an_unset_repository_slug_dies_at_line_219(
    tmp_path: pathlib.Path,
) -> None:
    """Eight outputs, a global git config write, three tags, and THEN this."""
    old, new, files = run_both(
        tmp_path,
        env_extra={
            "GITHUB_PAT": "s3cr3t-app-token",
            "GITHUB_REPOSITORY": None,
            "GITHUB_EVENT_NAME": "pull_request",
        },
    )
    assert old[0] == 1
    assert strip_prog(old[2]).endswith("<prog>: line 219: GITHUB_REPOSITORY: unbound variable\n")
    assert old[1].count("=") == 8, "the expensive half has already run and reported"
    assert_identical(old, new, files)
    assert port.UNCHECKED_REQUIRED_ENV == "GITHUB_REPOSITORY"
    assert port.FETCH_URL_LINE == 219


def test_an_empty_repository_slug_is_accepted_and_fetched(tmp_path: pathlib.Path) -> None:
    """`${VAR}` refuses UNSET and accepts EMPTY, so this one reaches the network layer."""
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_REPOSITORY": "",
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_TAGS": "v1.2.3",
        },
    )
    assert old[0] == 0
    assert (
        "git fetch --tags --force --no-recurse-submodules "
        "https://x-access-token:s3cr3t-app-token@" + GH_HOST + "/.git\n"
    ) in files["old_calls"]
    assert ("git fetch --tags --force --no-recurse-submodules " + GH_ORIGIN + "/.git\n") in (
        files["new_calls"] or ""
    ), "the 773eccc5 delta: the port fetches from the bare remote"
    assert_identical(old, new, files)
    assert port.fetch_url("") == GH_ORIGIN + "/.git"


def test_three_failed_fetches_refuse_to_compute_a_version(tmp_path: pathlib.Path) -> None:
    """The whole retry ladder, its backoff, its refusal, and its redaction.

    Costs the real 15 seconds per side, because the two implementations must sleep the same amount: a fake `sleep` on the PATH would be used by bash and not by Python, and the call logs would then disagree for a reason that has nothing to do with the port.
    """
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_FETCH_FAIL": "1",
        },
        timeout=120,
    )
    assert old[0] == 1
    assert files["old_calls"].count("git fetch") == 3
    assert "⚠ Tag fetch attempt 1/3 failed\n⚠ Tag fetch attempt 2/3 failed\n" in old[2]
    assert "⚠ Tag fetch attempt 3/3 failed\n" in old[2]
    assert (
        "✗ Could not fetch tags after 3 attempts; refusing to compute a version from a "
        "tag list that may be stale.\n"
    ) in old[2]
    assert "s3cr3t-app-token" not in old[2], "the app token must never reach the log"
    assert ("@" + GH_HOST) in old[2], "the diagnostic must survive"
    assert "***" in old[2], "redacted, not suppressed"
    assert ("%s/%s.git" % (GH_ORIGIN, GH_REPO)) in new[2], (
        "the port's diagnostic names the bare URL"
    )
    # The two closure tags read the tag list themselves (step 5); no further read may follow the refused fetch.
    assert calls_of(files).count("git tag") == 2, "no version may be computed from a stale list"
    assert calls_of(files).endswith(".git\n"), "the refused fetch is the last call"
    assert_identical(old, new, files)


def test_a_good_fetch_that_finds_no_tags_refuses_too(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={**PAT_ENV, "GITHUB_EVENT_NAME": "pull_request", "FAKE_GIT_TAGS": ""},
    )
    assert old[0] == 1
    assert "✗ Tag fetch succeeded but no v* tag exists" in old[2]
    assert "git tag -l v* --sort=-v:refname" in files["old_calls"]
    assert_identical(old, new, files)


def test_a_failing_tag_read_dies_silently_under_pipefail(tmp_path: pathlib.Path) -> None:
    """`git ... | head -1` with pipefail: git's status, and not a word of the script's own."""
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_TAGS": "v1.2.3",
            "FAKE_GIT_TAG_EXIT": "9",
        },
    )
    assert old[0] == 9
    assert "Latest tag" not in old[2]
    assert "no v* tag exists" not in old[2], "a failed read is not an empty read"
    assert_identical(old, new, files)


def test_the_version_sort_is_gits_and_only_the_first_line_is_taken(
    tmp_path: pathlib.Path,
) -> None:
    old, new, files = run_both(
        tmp_path,
        env_extra={
            **PAT_ENV,
            "GITHUB_EVENT_NAME": "pull_request",
            "FAKE_GIT_TAGS": "v1.10.0 v1.9.0",
        },
    )
    assert "✓ Latest tag: v1.10.0" in old[2]
    assert "✓ Next version: 1.10.1 (from tag: 1.10.0)" in old[2]
    assert_identical(old, new, files)


def test_redact_replaces_every_occurrence_and_leaves_the_rest() -> None:
    """The `sed s|tok|***|g` half, as a unit, including the empty-token stand-in."""
    assert port.redact(b"a tok b tok\n", "tok") == b"a *** b ***\n"
    assert port.redact(b"nothing here\n", "tok") == b"nothing here\n"
    assert port.redact(b"x __no_github_pat_set__ y", "") == b"x *** y"
    assert port.redact(b"\xff\xfe binary", "tok") == b"\xff\xfe binary"


# --------------------------------------------------------------------------- Colour, and the pins ---------------------------------------------------------------------------


def test_colour_is_emitted_on_a_terminal_by_both_sides(tmp_path: pathlib.Path) -> None:
    old, new, files = run_both(tmp_path, "--check-only", env_extra=dict(PAT_ENV), tty="stderr")
    assert diff.escape_bytes(old[2]) > 0, "the twin must colour a tty"
    assert diff.escape_bytes(old[1]) == 0, "stdout is data and must never be coloured"
    assert_identical(old, new, files)


def test_the_pinned_line_numbers_still_point_at_the_twins_lines() -> None:
    """Every constant the port prints inside a bash-shaped diagnostic.

    Without this the port would keep printing `line 219` after someone inserted a line above it, and every differential above would still pass -- both sides would be wrong together until the twin moved, and the failure would then name a byte difference instead of the reason for it.
    """
    pinned = (
        port.WRITE_OUTPUT_LINE,
        port.GIT_CONFIG_LINE,
        port.GIT_SUBMODULE_LINE,
        TWIN_DETECT_BUMP_TYPE_LINE,
        port.FETCH_URL_LINE,
        port.GIT_FETCH_LINE,
        port.GIT_TAG_LINE,
    )
    # The golden's key names the twelve lines that were read when it was frozen. The five sibling lines (the `generate-tag.sh` and `resolve-version.sh` substitutions) died with the exec they described, and the key keeps their numbers so the frozen answer still matches.
    frozen_lines = (43, 104, 111, 141, 159, 160, 175, 219, 234, 280, 288, 290)
    assert set(pinned) <= set(frozen_lines), "a pinned constant moved off the frozen lines"

    def read_twin():
        with open("%s/%s" % (diff.repo(), TWIN), encoding="utf-8") as handle:
            lines = handle.read().split("\n")
        return 0, "".join("%d\t%s\n" % (n, lines[n - 1]) for n in frozen_lines), ""

    # The twin is retired (PLAN-retire-bash-oracles B3): the lines at the pinned numbers are frozen with it, so a pin that moves names a line the golden never held.
    frozen = dict(
        line.split("\t", 1)
        for line in diff.twin_call(TWIN, ["pinned lines %r" % (list(frozen_lines),)], read_twin)[
            1
        ].splitlines()
    )

    def at(number: int) -> str:
        return frozen[str(number)]

    assert 'echo "${key}=${value}" >>"$OUTPUT_FILE"' in at(port.WRITE_OUTPUT_LINE)
    assert "git config --global url." in at(port.GIT_CONFIG_LINE)
    assert "git submodule update --init --recursive private/" in at(port.GIT_SUBMODULE_LINE)
    assert TWIN_DETECT_BUMP_TYPE in at(TWIN_DETECT_BUMP_TYPE_LINE)
    assert "FETCH_URL=" in at(port.FETCH_URL_LINE)
    assert "git fetch --tags --force --no-recurse-submodules" in at(port.GIT_FETCH_LINE)
    assert "git tag -l 'v*' --sort=-v:refname" in at(port.GIT_TAG_LINE)


def test_the_siblings_run_in_process_and_no_script_path_is_named() -> None:
    """The cutover, pinned: step 5 and step 6c call the Python ports directly, and the module names no `.sh` sibling."""
    source = inspect.getsource(port)
    for retired in ("scripts/ci/generate-tag.sh", "scripts/version/resolve-version.sh"):
        assert retired not in source, retired
    assert port.generate_tag.__name__ == "rediacc_ci.ci.generate_tag"
    assert port.resolve_version.__name__ == "rediacc_ci.version.resolve_version"
    for constant in ("GENERATE_TAG", "RESOLVE_VERSION"):
        assert not hasattr(port, constant), constant


def test_the_port_runs_the_python_label_readers_and_never_the_bash_ones() -> None:
    """The cutover, pinned: neither bash label reader is named anywhere in the port's source, and the module the decider child runs is importable."""
    source = inspect.getsource(port)
    for twin in (TWIN_DETECT_BUMP_TYPE, TWIN_DISPATCH_RELEASE):
        assert twin not in source, "%s is named by the port again" % twin
    assert importlib.import_module(port.DISPATCH_RELEASE_MODULE).STABLE_LINE == port.STABLE_LINE
    assert port.detect_bump_type.__name__ == "rediacc_ci.version.detect_bump_type"

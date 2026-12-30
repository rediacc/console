"""`rediacc_ci.private.run_account`, driven against the bytes its bash twin produced.

THE TWIN HAS BEEN DELETED. While both copies existed this file ran `.ci/scripts/private/run-account.sh` and the port over one fixture tree apiece and compared four channels: the exit code, stdout, stderr and the recorded argv of every `npm` call. Every case now compares against `goldens/run-account/`, which holds the twin's OWN recorded bytes; each golden's provenance header
carries the blob sha, so `git cat-file -p <sha>` still yields the program that produced them.

THE LEDGER IS the ledger (deleted in commit:936280cd35), TEN rows over ten distinct trees, every one EQUIVALENT. The older `w7p6-run-account` file exists with five rows and is deliberately not the citation: the w7p4b rows are the ones whose recorded `old.cmd` names this bash path and whose `new.cmd` names the module spec that replaced it.

NO REAL `npm` IS EVER INVOKED. `npm ci` in `private/account` is a full clean install of that submodule's dependency tree and `npm run test` is its whole vitest suite; a case that shelled out to either would take minutes, would need the network, and would SKIP on a checkout without the submodule, which is the exact failure the CI arm exists to prevent. `npm` is a recording fake on a
scratch PATH: it appends its cwd and full argv to a log, writes canned bytes to BOTH streams, and exits with a status chosen per subcommand.

WHY THE CALL LOG IS ONE OF THE FOUR. It carries each `npm` invocation's CWD because `cd "$ACCOUNT_DIR"` is the only thing that points npm at the right package, and a port that used a `cwd=` argument for one call and not the other would print an identical transcript while installing into the console root.

It carries the ARGV because `ci` and `run test` are different claims about what happened.

THE CALL LOG IS ALSO WHERE THE ORDERING DEFECT STAYS VISIBLE. `deploy` and `bogus` both run `npm ci` BEFORE the stage is validated, so a refusal costs a full dependency install. That is reproduced, not fixed, and `test_an_unknown_stage_still_pays_for_npm_ci` reads it off the recordings.

PATH IS REPLACED, NEVER PREPENDED, and this host HAS a real `npm`. A prepend would leave the "npm is missing" case silently consulting it, and `_binder` asserts the exclusion really took.

WHAT IS MASKED: the fixture root as `<root>`, the scratch directory as `<tmp>`, and the `<$0>: line <n>: ` prefix that bash writes and the port composes from its own frame. `test_the_mask_does_not_hide_the_message` pins that nothing else is collapsed.
"""

import json
import pathlib
import re
import shutil
import subprocess
import sys
from typing import Any, cast

import pytest
import yaml

from rediacc_ci import paths
from rediacc_ci.private import run_account
from rediacc_ci.tests import frozen

ROOT = paths.repo_root()
SLUG = "run-account"
TWIN = ROOT / ".ci" / "scripts" / "private" / "run-account.sh"
PORT = ROOT / ".ci" / "rediacc_ci" / "private" / "run_account.py"

TWIN_REL = pathlib.PurePosixPath(".ci/scripts/private/run-account.sh")
PORT_REL = pathlib.PurePosixPath(".ci/rediacc_ci/private/run_account.py")

# The recording `npm`. Its status is chosen per SUBCOMMAND so a case can make the install fail without also failing the tests, which is the difference between "exit with npm ci's code" and "exit with npm run test's code".
FAKE_NPM = """#!/usr/bin/env python3
import os, pathlib, sys
LOG = %(log)r
RC_CI = %(rc_ci)d
RC_TEST = %(rc_test)d
args = sys.argv[1:]
with pathlib.Path(LOG).open("a", encoding="utf-8") as fh:
    fh.write("\\t".join(["npm", os.getcwd(), *args]) + "\\n")
sys.stdout.write("npm %%s stdout\\n" %% " ".join(args))
sys.stdout.flush()
sys.stderr.write("npm %%s stderr\\n" %% " ".join(args))
sys.stderr.flush()
sys.exit(RC_CI if args[:1] == ["ci"] else RC_TEST)
"""

# Everything both subjects need once PATH is rebuilt from scratch, MINUS `npm`, which is supplied per case. Named rather than derived: a PATH built by copying "everything except npm" is a PATH nobody can state, and the first tool it forgot would look like a divergence in the subject rather than a hole in the harness.
NEEDED = (
    "bash",
    "sh",
    "python3",
    "uname",
    "dirname",
    "cat",
    "grep",
    "sed",
    "rm",
    "mkdir",
    "env",
    "ls",
)

SHELL_PREFIX = re.compile(r"^[^\n]*?: line \d+: ", re.MULTILINE)


def _mask(text: str, root: pathlib.Path, tmp: pathlib.Path) -> str:
    text = SHELL_PREFIX.sub("<shell>: ", text)
    return text.replace(str(root), "<root>").replace(str(tmp), "<tmp>")


def _fixture(
    tmp_path: pathlib.Path,
    *,
    account: str = "package",
    node_modules: bool = False,
    twin: bool = False,
) -> pathlib.Path:
    """A tree shaped like the repository, holding COPIES of both subjects.

    Copies, because each subject derives the console root from its own location (`BASH_SOURCE` / `__file__`, then three directories up). Driving the tracked files with a `cwd` would point both at the REAL repository and the npm fake would run in the real `private/account`.

    `account` takes the four shapes the `-f "$ACCOUNT_DIR/package.json"` guard can meet:

      "package"  a real package.json
      "none"     the directory exists and is empty (an uninitialised submodule)
      "absent"   no `private/account` at all
      "dir"      a DIRECTORY named package.json, which FAILS `-f` and therefore
                 takes the same arm as "none". This is the case that shows the
                 guard is a file test, not an existence test.
    """
    root = tmp_path.resolve() / "tree"
    (root / ".ci" / "scripts" / "private").mkdir(parents=True)
    (root / ".ci" / "scripts" / "lib").mkdir(parents=True)
    (root / ".ci" / "rediacc_ci" / "private").mkdir(parents=True)
    if twin:
        # ONLY WHEN THE TWIN IS THE SUBJECT, which is the one-shot recorder and nothing else. The suite drives the port or a throwaway mutant of it, and the twin is no longer in the tree to copy.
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

    account_dir = root / "private" / "account"
    if account != "absent":
        account_dir.mkdir(parents=True)
    if account == "package":
        (account_dir / "package.json").write_text('{"name": "@rediacc/account"}\n', encoding="utf8")
    elif account == "dir":
        (account_dir / "package.json").mkdir()
    if node_modules:
        (account_dir / "node_modules").mkdir(parents=True, exist_ok=True)
    return root


def _binder(
    tmp_path: pathlib.Path,
    *,
    npm: str = "ok",
    rc_ci: int = 0,
    rc_test: int = 0,
) -> str:
    """The COMPLETE PATH for one case: named real tools, plus the fake `npm`.

    `npm` is one of "ok" (a recording fake) and "missing" (absent from PATH entirely), which is the arm where bash writes its own `command not found`.
    """
    binder = tmp_path.resolve() / "bin"
    if binder.exists():
        shutil.rmtree(binder)
    binder.mkdir(parents=True)
    for tool in NEEDED:
        target = shutil.which(tool)
        if target is None:
            continue
        (binder / tool).symlink_to(target)
    if npm == "ok":
        fake = binder / "npm"
        fake.write_text(
            FAKE_NPM
            % {
                "log": str(tmp_path.resolve() / "calls.log"),
                "rc_ci": rc_ci,
                "rc_test": rc_test,
            },
            encoding="utf-8",
        )
        fake.chmod(0o755)
    assert shutil.which("bash", path=str(binder)), "the restricted PATH cannot run the twin"
    assert shutil.which("python3", path=str(binder)), "the restricted PATH cannot run the port"
    if npm == "missing":
        assert shutil.which("npm", path=str(binder)) is None, (
            "the probe cannot fire: npm is still reachable on the scratch PATH"
        )
    return str(binder)


def _run(
    subject: pathlib.PurePosixPath,
    root: pathlib.Path,
    tmp_path: pathlib.Path,
    binder: str,
    argv: tuple[str, ...] = (),
    env_extra: dict[str, str] | None = None,
) -> dict[str, object]:
    """Drive one subject from a NEUTRAL cwd and collect all four observables.

    Neutral, because both subjects `cd` into the account directory and the recorded cwd is what proves it. Starting inside the fixture would make the `cd` unobservable.
    """
    cwd = tmp_path.resolve() / "elsewhere"
    cwd.mkdir(exist_ok=True)
    env = {
        "PATH": binder,
        "HOME": str(tmp_path),
        "PYTHONDONTWRITEBYTECODE": "1",
        # The port imports `rediacc_ci.log`; the COPY under the fixture is what runs, so the package has to come from the real checkout. This is the only thing the fixture borrows from outside itself.
        "PYTHONPATH": str(ROOT / ".ci"),
    }
    env.update(env_extra or {})
    runner = "bash" if subject.suffix == ".sh" else "python3"
    proc = subprocess.run(
        [runner, str(root / subject), *argv],
        capture_output=True,
        text=True,
        env=env,
        cwd=str(cwd),
        check=False,
        timeout=120,
    )
    log = tmp_path.resolve() / "calls.log"
    calls: list[str] = []
    if log.exists():
        calls = [line for line in log.read_text(encoding="utf-8").splitlines() if line]
        log.unlink()
    return {
        "exit": proc.returncode,
        "stdout": _mask(proc.stdout, root, tmp_path.resolve()),
        "stderr": _mask(proc.stderr, root, tmp_path.resolve()),
        "calls": [_mask(line, root, tmp_path.resolve()) for line in calls],
    }


# name -> the wiring this case is driven with, preserved verbatim from the differential.
CASE_KW = {
    "no-argument-means-stage-quality": ({}, {}, {}),
    "stage-quality": ({}, {}, {"argv": ("quality",)}),
    "stage-test": ({}, {}, {"argv": ("test",)}),
    "empty-stage-becomes-quality": ({}, {}, {"argv": ("",)}),
    "extra-arguments-are-dropped": ({}, {}, {"argv": ("test", "deploy")}),
    "deploy-refuses-with-five-lines": ({}, {}, {"argv": ("deploy",)}),
    "an-unknown-stage-is-named-and-refused": ({}, {}, {"argv": ("bogus",)}),
    "a-flag-is-just-an-unknown-stage": ({}, {}, {"argv": ("--help",)}),
    "the-stage-match-is-case-sensitive": ({}, {}, {"argv": ("TEST",)}),
    "node-modules-present-skips-npm-ci": ({"node_modules": True}, {}, {"argv": ("test",)}),
    "node-modules-present-and-unknown-stage": ({"node_modules": True}, {}, {"argv": ("bogus",)}),
    "npm-ci-failure-is-passed-through": ({}, {"rc_ci": 3}, {"argv": ("test",)}),
    "npm-test-failure-is-passed-through": ({}, {"rc_test": 5}, {"argv": ("test",)}),
    "npm-test-failure-status-one": ({"node_modules": True}, {"rc_test": 1}, {"argv": ("quality",)}),
    "npm-is-not-on-path": ({}, {"npm": "missing"}, {"argv": ("test",)}),
    "npm-is-not-on-path-and-npm-ci-is-skipped": (
        {"node_modules": True},
        {"npm": "missing"},
        {"argv": ("test",)},
    ),
    "submodule-absent-locally": ({"account": "none"}, {}, {"argv": ("test",)}),
    "submodule-absent-in-ci-is-fatal": (
        {"account": "none"},
        {},
        {"argv": ("test",), "env_extra": {"CI": "true"}},
    ),
    "submodule-absent-ci-false": (
        {"account": "none"},
        {},
        {"argv": ("test",), "env_extra": {"CI": "false"}},
    ),
    "ci-is-tested-against-the-literal-true": (
        {"account": "none"},
        {},
        {"argv": ("test",), "env_extra": {"CI": "1"}},
    ),
    "github-actions-alone-takes-the-local-arm": (
        {"account": "none"},
        {},
        {"argv": ("test",), "env_extra": {"GITHUB_ACTIONS": "true"}},
    ),
    "no-account-directory-at-all": ({"account": "absent"}, {}, {"argv": ("test",)}),
    "package-json-is-a-directory-so-it-fails-minus-f": (
        {"account": "dir"},
        {},
        {"argv": ("test",)},
    ),
    "the-guard-runs-before-the-stage-is-looked-at": (
        {"account": "none"},
        {},
        {"argv": ("deploy",), "env_extra": {"CI": "true"}},
    ),
}


CASES = tuple(CASE_KW)

CALLS_MARKER = "--- calls ---\n"


def run(
    tmp_path: pathlib.Path, name: str, *, subject_rel: pathlib.PurePosixPath = PORT_REL
) -> dict[str, object]:
    """One subject, once, over this case's own fixture."""
    fixture_kw, binder_kw, run_kw = CASE_KW[name]
    root = _fixture(tmp_path, **fixture_kw, twin=subject_rel.suffix == ".sh")
    binder = _binder(tmp_path, **binder_kw)
    return _run(subject_rel, root, tmp_path, binder, **run_kw)


def render(out: dict[str, object]) -> str:
    return "%s%s%s\n" % (
        frozen.render(out["exit"], out["stdout"], out["stderr"]),
        CALLS_MARKER,
        json.dumps(out["calls"], indent=2),
    )


def recorded(name: str) -> dict[str, object]:
    text = frozen.read(SLUG, name)
    exit_line, rest = text.split("\n", 1)
    stdout, rest = rest.split("--- stdout ---\n", 1)[1].split("--- stderr ---\n", 1)
    stderr, calls = rest.split(CALLS_MARKER, 1)
    return {
        "exit": int(exit_line.removeprefix("exit: ")),
        "stdout": stdout,
        "stderr": stderr,
        "calls": json.loads(calls),
    }


# DELIBERATE DEPARTURES FROM THE TWIN, on the command line only. The twin dropped every argument after the stage, and a flag in the stage's place was run as a stage name; the port's `__main__` now refuses both with exit 2 before anything runs (check:ci-gate-argv), so a typo cannot read as the gate it meant. The goldens stay as the twin's record; these cases assert the refusal instead of the twin's output.
REFUSED_AT_THE_ARGV = ("extra-arguments-are-dropped", "a-flag-is-just-an-unknown-stage")


def compare(tmp_path: pathlib.Path, name: str) -> dict[str, object]:
    got = run(tmp_path, name)
    if name in REFUSED_AT_THE_ARGV:
        assert got["exit"] == 2, "%s: exit %r, wanted the argv refusal" % (name, got["exit"])
        assert "run_account.py" in str(got["stderr"]), got["stderr"]
        assert not got["calls"], "%s ran %r after refusing" % (name, got["calls"])
        return got
    want = recorded(name)
    for field in ("exit", "stdout", "stderr", "calls"):
        assert got[field] == want[field], "%s: %s diverged:\n twin: %r\n port: %r" % (
            name,
            field,
            want[field],
            got[field],
        )
    return got


@pytest.mark.parametrize("name", CASES)
def test_port_matches_the_twins_recorded_output(tmp_path, name):
    compare(tmp_path, name)


def test_every_case_has_a_golden_and_no_golden_is_orphaned():
    """ANTI-VACUITY on the corpus: a case whose golden vanished would pass by never being compared, and a golden nothing reads is a recording of a case that stopped running."""
    frozen.assert_corpus(SLUG, set(CASES))


def test_no_recording_carries_a_host_path():
    """The scratch tree and the fixture root are masked, so a golden naming either would be one that reds on another machine."""
    for name in CASES:
        out = recorded(name)
        blob = "\n".join([out["stdout"], out["stderr"], json.dumps(out["calls"])])
        assert str(ROOT) not in blob, name
        assert "/tmp/" not in blob, name


def test_the_recording_npm_is_actually_reached():
    """ANTI-VACUITY. Every comparison above is worthless if npm never ran, and a port that printed the same banner while running nothing would satisfy a stdout-only comparison and test no account code at all."""
    out = recorded("stage-test")
    assert out["calls"], "the recording npm was never invoked; this file proves nothing"
    assert len(out["calls"]) == 2, "npm ran %d times, not twice" % len(out["calls"])
    install, tests = (line.split("\t") for line in out["calls"])
    assert install[0] == "npm"
    assert install[1] == "<root>/private/account", (
        "npm ci ran in %r, not in the account directory" % install[1]
    )
    assert install[2:] == ["ci"], install
    assert tests[1] == "<root>/private/account", (
        "npm run test ran in %r, not in the account directory" % tests[1]
    )
    assert tests[2:] == ["run", "test"], tests
    assert out["exit"] == 0


def test_the_ci_arm_is_the_reason_the_guard_exists():
    """A missing submodule under CI must be FATAL.

    The twin spelled out why: `check:ci-account-server` is a gate in `ci-quality.yml`, and an exit 0 here would report the account suite as passing while it never ran. This is the single assertion in the file whose failure would mean the gate had become vacuous.
    """
    out = recorded("submodule-absent-in-ci-is-fatal")
    assert out["exit"] == 1
    assert "submodule not checked out" in out["stderr"], out["stderr"]
    assert "failing rather than reporting success for tests that never ran" in out["stderr"]
    assert out["calls"] == [], "npm ran anyway"


def test_the_local_arm_is_a_silent_pass_and_that_is_the_hole():
    """THE COMPLEMENT, and a REAL HOLE IN THE LOCAL GATE, pinned rather than fixed. `npm run check:ci-account-server` on a checkout without the submodule prints two warnings and exits 0, so the gate reports success having run nothing. Closing it is a cutover-box decision, not a port's."""
    out = recorded("submodule-absent-locally")
    assert out["exit"] == 0
    assert "skipping." in out["stderr"], out["stderr"]
    assert "in CI it is a hard failure" in out["stderr"]
    assert out["calls"] == [], "npm ran without a submodule"


def test_the_stage_runs_when_the_submodule_is_there():
    """THE NEGATIVE CONTROL on the guard. A gate with only positive controls will happily refuse on a tree where nothing is wrong."""
    out = recorded("node-modules-present-skips-npm-ci")
    assert out["exit"] == 0, "a healthy tree was refused"
    assert len(out["calls"]) == 1, "the tests did not run"
    assert "Running account tests..." in out["stderr"]


def test_an_unknown_stage_still_pays_for_npm_ci():
    """A DEFECT IN THE TWIN, PINNED RATHER THAN FIXED.

    `cd`, then `npm ci`, THEN the `case`. So `bogus` and `deploy` each perform a full clean install of the account server's dependency tree and only then refuse. The day that validation moves above the install, these recordings go red and name the decision.
    """
    for name in ("an-unknown-stage-is-named-and-refused", "deploy-refuses-with-five-lines"):
        out = recorded(name)
        assert out["exit"] == 1, name
        assert [line.split("\t")[2:] for line in out["calls"]] == [["ci"]], (
            "%s ran %r before refusing" % (name, out["calls"])
        )


def test_deploy_refuses_with_all_five_lines_and_names_the_real_script():
    """The refusal is the feature: it exists because this stage once published an orphan worker from `private/account`'s local-dev wrangler.toml. All five lines are contract, and the last one is the route a caller must take instead."""
    out = recorded("deploy-refuses-with-five-lines")
    assert out["exit"] == 1
    assert out["stderr"].count("✗") == 5, out["stderr"]
    assert "wrangler.{eu,us,asia}.toml" in out["stderr"]
    assert (
        "PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_account --region <eu|us|asia> [--target edge]"
        in (out["stderr"])
    )


def test_the_mask_does_not_hide_the_message():
    """A CONTROL ON THE CONTROL, and half of it is what the deletion cost.

    `_mask` collapses the `<$0>: line <n>: ` prefix; if it were greedier it would hide real divergences and every case above would pass for the wrong reason. The unit half below still drives that directly. What is gone is the half that ran BOTH subjects with no `npm` on PATH and asserted their raw prefixes DIFFER, which was the proof that the mask was necessary rather than
    decorative; the twin's own prefix survives only in the blob every golden header names.
    """
    sample = "/a/b/twin.sh: line 47: npm: command not found\nkept: line noise\n"
    masked = _mask(sample, pathlib.Path("/nowhere"), pathlib.Path("/nowhere-either"))
    assert masked == "<shell>: npm: command not found\nkept: line noise\n", masked

    out = recorded("npm-is-not-on-path")
    assert out["exit"] == 127
    assert "<shell>: npm: command not found" in out["stderr"], out["stderr"]


def test_a_planted_install_in_the_wrong_directory_is_caught(tmp_path):
    """THE CONTROL ON THE GOLDENS. Install from the console root instead of the account directory.

    `cd "$ACCOUNT_DIR"` is the only thing pointing npm at the right package, and npm is perfectly happy to install a different one: the mutant prints the same two banners, exits 0, and differs only in the CWD the recorded call log carries. That is the whole reason the log records a cwd at all.

    The mutant is a throwaway copy placed at the port's own path inside the fixture tree, which is where the subject resolves its root from; the tracked port is never touched.
    """
    original = PORT.read_text(encoding="utf-8")
    anchor = "        os.chdir(account_dir)\n"
    assert original.count(anchor) == 1, "the plant's anchor moved"
    mutated = original.replace(anchor, "        pass\n")

    name = "stage-test"
    want = recorded(name)
    fixture_kw, binder_kw, run_kw = CASE_KW[name]
    root = _fixture(tmp_path / "planted", **fixture_kw)
    (root / PORT_REL).write_text(mutated, encoding="utf-8")
    binder = _binder(tmp_path / "planted", **binder_kw)
    got = _run(PORT_REL, root, tmp_path / "planted", binder, **run_kw)

    assert all(line.split("\t")[1] == "<root>/private/account" for line in want["calls"]), (
        "the recorded corpus moved"
    )
    assert [line.split("\t")[1] for line in got["calls"]] == ["<tmp>/elsewhere"] * 2, (
        "the plant did not move the install: %r" % got["calls"]
    )
    for field in ("exit", "stdout", "stderr"):
        assert got[field] == want[field], "only the recorded cwd may differ: %s" % field

    compare(tmp_path / "good", name)
    assert PORT.read_text(encoding="utf-8") == original


@pytest.mark.parametrize(
    "stdout",
    ["", "not json\n", "[]\n", '{"carried": 1}\n', '{"carried": 1, "total": 2, "run": "x"}\n'],
)
def test_a_planner_that_exits_zero_with_an_unusable_plan_falls_back_to_a_full_run(
    tmp_path, monkeypatch, stdout
):
    """Review 2159714a.4: the docstring promises a planner failure runs every file, and an rc=0 planner with empty, non-JSON or wrongly shaped stdout is one."""
    script = tmp_path.joinpath(*run_account.CARRY_SCRIPT)
    script.parent.mkdir(parents=True)
    script.write_text("", encoding="utf-8")
    monkeypatch.delenv("CI", raising=False)
    monkeypatch.setattr(
        run_account.subprocess,
        "run",
        lambda argv, **_k: subprocess.CompletedProcess(argv, 0, stdout, ""),
    )
    assert run_account._carry_plan(tmp_path) is None


def test_a_well_formed_plan_is_returned(tmp_path, monkeypatch):
    """Control for the fallback cases: a plan of the planner's shape is used, not discarded."""
    script = tmp_path.joinpath(*run_account.CARRY_SCRIPT)
    script.parent.mkdir(parents=True)
    script.write_text("", encoding="utf-8")
    monkeypatch.delenv("CI", raising=False)
    plan = {"carried": 1, "total": 2, "run": ["account-server:a.test.ts"]}
    monkeypatch.setattr(
        run_account.subprocess,
        "run",
        lambda argv, **_k: subprocess.CompletedProcess(argv, 0, "noise\n" + json.dumps(plan), ""),
    )
    assert run_account._carry_plan(tmp_path) == plan


def test_a_traced_run_turns_the_carry_off(tmp_path, monkeypatch):
    """A path trace exports CI_UNIT_CARRY=0 (path-trace.ts COLD_CACHE_ENV): the planner is never asked, so every unit runs and the trace sees the cold read set."""
    script = tmp_path.joinpath(*run_account.CARRY_SCRIPT)
    script.parent.mkdir(parents=True)
    script.write_text("", encoding="utf-8")
    monkeypatch.delenv("CI", raising=False)
    plan = {"carried": 1, "total": 2, "run": ["account-server:a.test.ts"]}
    asked: list[list[str]] = []

    def planner(argv, **_k):
        asked.append(argv)
        return subprocess.CompletedProcess(argv, 0, json.dumps(plan), "")

    monkeypatch.setattr(run_account.subprocess, "run", planner)
    monkeypatch.setenv(run_account.CARRY_OFF_ENV, "0")
    assert run_account._carry_plan(tmp_path) is None
    assert asked == []
    # CONTROL: any other value keeps the carry.
    monkeypatch.setenv(run_account.CARRY_OFF_ENV, "1")
    assert run_account._carry_plan(tmp_path) == plan


def _drive_run_tests(tmp_path, monkeypatch, plan, rc, write_report):
    """`_run_tests` over a fixed plan with the npm and planner calls recorded: the npm argv lists and the planner argv lists, in order. `write_report` makes the fake npm leave a JSON report where the reporter flag points."""
    monkeypatch.setattr(run_account, "_carry_plan", lambda _root: plan)
    npm_calls: list[list[str]] = []

    def fake_npm(args):
        npm_calls.append(list(args))
        flag = [a for a in args if a.startswith("--outputFile.json=")]
        if write_report and flag:
            pathlib.Path(flag[0].split("=", 1)[1]).write_text('{"testResults": []}')
        return rc

    tool_calls: list[list[str]] = []
    monkeypatch.setattr(run_account, "_npm", fake_npm)
    monkeypatch.setattr(
        run_account.subprocess,
        "run",
        lambda argv, **_k: (
            cast("Any", tool_calls).append(list(argv)) or subprocess.CompletedProcess(argv, 0)
        ),
    )
    got = run_account._run_tests(tmp_path)
    return got, npm_calls, tool_calls


PLAN = {"carried": 3, "total": 5, "run": ["account-server:tests/a.test.ts"]}


def test_a_red_run_records_the_files_its_report_marks_passed(tmp_path, monkeypatch):
    """Item 37731e01: one red file used to record nothing, so every later run re-ran all 656 files. A red run with a JSON report now hands that report to `record --report`, which keeps only the files it marks passed."""
    rc, npm_calls, tool_calls = _drive_run_tests(tmp_path, monkeypatch, PLAN, 1, True)
    assert rc == 1, "the gate's verdict stays the suite's exit code"
    assert any(a.startswith("--outputFile.json=") for a in npm_calls[0]), npm_calls
    assert "--reporter=minimal" in npm_calls[0]
    assert "--reporter=json" in npm_calls[0]
    records = [c for c in tool_calls if "record" in c]
    assert len(records) == 1, tool_calls
    assert records[0][-2] == "--report", tool_calls


def test_a_red_run_without_a_report_records_nothing(tmp_path, monkeypatch):
    """CONTROL: a run killed before vitest wrote its report has nothing to vouch for, so no record call is made."""
    rc, _npm_calls, tool_calls = _drive_run_tests(tmp_path, monkeypatch, PLAN, 1, False)
    assert rc == 1
    assert [c for c in tool_calls if "record" in c] == []


def test_a_green_run_records_every_file_it_ran(tmp_path, monkeypatch):
    """CONTROL: rc 0 keeps the plain `record`, which stores every unit the plan ran."""
    rc, _npm_calls, tool_calls = _drive_run_tests(tmp_path, monkeypatch, PLAN, 0, True)
    assert rc == 0
    records = [c for c in tool_calls if "record" in c]
    assert len(records) == 1, tool_calls
    assert records[0][-1] == "record", tool_calls


def test_a_stale_report_is_never_read_as_this_runs(tmp_path, monkeypatch):
    """A report left by an earlier run must not vouch for this one: it is removed before the suite starts, so a run that writes none records nothing."""
    report = tmp_path / run_account.REPORT_PATH
    report.parent.mkdir(parents=True)
    report.write_text('{"testResults": []}')
    rc, _npm_calls, tool_calls = _drive_run_tests(tmp_path, monkeypatch, PLAN, 1, False)
    assert rc == 1
    assert [c for c in tool_calls if "record" in c] == []


def _lock_mutex(gate_id: str) -> set[str]:
    lock = json.loads(paths.from_root("scripts", "ci-runner", "gates.lock.json").read_text())
    entry = next(g for g in lock if g["id"] == gate_id)
    return set(entry.get("mutex", []))


def test_the_portal_suite_never_waits_on_the_account_server_suite():
    """Item 37731e01: the two suites run different vitest packages (private/account and private/account/web) and share no file, port or module cache, yet one `account-vitest` mutex ran them one after the other, 3,895 s of a 4,063 s batch landing."""
    server = _lock_mutex("check:ci-account-server")
    web = _lock_mutex("check:ci-test-account-web")
    assert server, "the account server suite declares no mutex"
    assert web, "the portal suite declares no mutex"
    assert not server & web, "the account server and portal suites share %r" % (server & web)


def test_the_portal_vitest_gates_still_exclude_each_other():
    """CONTROL: the raw-key gate runs the portal's own vitest beside its module cache, so it keeps the portal suite's mutex; and the server suite keeps its own with the scope audit."""
    assert _lock_mutex("check:ci-account-raw-keys") & _lock_mutex("check:ci-test-account-web")
    assert _lock_mutex("check:ci-account-server") & _lock_mutex("check:ci-account-scope-audit")


def test_a_shard_reaches_vitest_and_leaves_the_carry_record_alone(tmp_path, monkeypatch):
    """A leg of `Quality / Account` runs a part of the suite: the part goes to vitest, and nothing is planned or recorded from it. Without the flag the whole suite runs, as before."""
    npm_calls: list[list[str]] = []

    def npm(args: list[str]) -> int:
        npm_calls.append(list(args))
        return 7

    monkeypatch.setattr(run_account, "_npm", npm)

    def planned(_root):
        raise AssertionError("a shard asked for the carry plan")

    monkeypatch.setattr(run_account, "_carry_plan", planned)
    assert run_account._run_tests(tmp_path, run_account.shard_of(["test", "--shard=2/4"])) == 7
    assert npm_calls == [["run", "test", "--", "--shard=2/4"]]
    assert run_account.shard_of(["test"]) == ""
    monkeypatch.setattr(run_account, "_carry_plan", lambda _root: None)
    run_account._run_tests(tmp_path)
    assert npm_calls[-1] == ["run", "test"]


def test_the_entry_takes_a_shard_after_the_stage_and_nothing_else():
    """The refusal comes before any work, so neither call reaches npm."""
    for extra in (["--shrad=1/4"], ["deploy"]):
        done = subprocess.run(
            [sys.executable, str(PORT), "test", *extra],
            capture_output=True,
            text=True,
            check=False,
            env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(ROOT / ".ci")},
        )
        assert done.returncode == 2, (extra, done.stdout, done.stderr)
        assert "--shard=<value>" in done.stderr, done.stderr


# job -> the one step its numbered legs run.
SUITE_LEGS = {
    "quality-account": "Run account integration tests",
    "quality-packages": "Account portal unit tests",
}


def suite_leg_problems(job: dict, suite: str) -> list[str]:
    """What is wrong with a job that runs its gates on the leg `gates` and the parts of `suite` on numbered legs: a part no leg runs, or a step no leg runs, would pass without a word."""
    problems = []
    parts = job["strategy"]["matrix"]["part"]
    numbered = [p for p in parts if isinstance(p, int)]
    named = [p for p in parts if not isinstance(p, int)]
    own = ["matrix.part == '%s'" % p for p in named]
    if "gates" not in parts:
        problems.append("no leg runs the gates")
    if numbered != list(range(1, len(numbered) + 1)) or not numbered:
        problems.append("the numbered legs are %r" % numbered)
    if job["strategy"].get("fail-fast") is not False:
        problems.append("a red leg cancels the others")
    if "matrix.part" not in job["name"]:
        problems.append("the legs share one name")
    seen = False
    for step in job["steps"]:
        name, cond = step.get("name", ""), str(step.get("if", ""))
        if name == suite:
            seen = True
            if any("matrix.part != '%s'" % p not in cond for p in named):
                problems.append("%s does not run on the numbered legs alone: %s" % (name, cond))
            if not step["run"].endswith("--shard=${{ matrix.part }}/%d" % len(numbered)):
                problems.append(
                    "%s does not run part k of %d: %s" % (name, len(numbered), step["run"])
                )
        elif "steps.setup.outcome" in cond and not any(leg in cond for leg in own):
            problems.append("%s runs on every leg: %s" % (name, cond))
    if not seen:
        problems.append("no step named %s" % suite)
    conditions = [str(step.get("if", "")) for step in job["steps"]]
    problems += [
        "no step runs on the leg %s" % name
        for name, leg in zip(named, own, strict=True)
        if not any(leg in cond for cond in conditions)
    ]
    return problems


def _quality_jobs() -> dict:
    return yaml.safe_load(
        paths.from_root(".github", "workflows", "ci-quality.yml").read_text(encoding="utf-8")
    )["jobs"]


@pytest.mark.parametrize("name", sorted(SUITE_LEGS))
def test_the_legs_of_an_account_suite_cover_all_of_it_once(name):
    assert suite_leg_problems(_quality_jobs()[name], SUITE_LEGS[name]) == []


@pytest.mark.parametrize("name", sorted(SUITE_LEGS))
def test_a_lost_leg_a_wrong_divisor_and_a_doubled_gate_are_each_caught(name):
    """CONTROLS over the real job, one change each."""
    suite = SUITE_LEGS[name]

    def planted(change) -> list[str]:
        job = _quality_jobs()[name]
        change(job, next(s for s in job["steps"] if s.get("name") == suite))
        return suite_leg_problems(job, suite)

    assert planted(lambda job, _s: job["strategy"]["matrix"]["part"].remove("gates"))
    assert planted(lambda job, _s: job["strategy"]["matrix"]["part"].pop())
    assert planted(lambda job, _s: job["strategy"]["matrix"]["part"].append("idle"))
    assert planted(lambda _j, step: step.update(run=step["run"][:-1] + "9"))
    assert planted(lambda _j, step: step.update({"if": "${{ matrix.part == 'gates' }}"}))
    assert planted(
        lambda job, _s: job["steps"].append(
            {"name": "x", "if": "${{ steps.setup.outcome == 'success' }}", "run": "true"}
        )
    )

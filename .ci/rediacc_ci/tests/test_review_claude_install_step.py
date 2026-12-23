"""The review workflow's own Claude Code install (`ops-claude-review.yml`), run for real with stand-ins.

The step's `run:` block goes through `bash -e`, as GitHub runs it, with `python3`, `npm` and `node` replaced on PATH, so nothing is downloaded. Held here: the version
comes from CLAUDE_CODE_VERSION and is asserted after the install, the release-age cutoff reaches npm, a failed cutoff stops the step before npm, and the step stands
before the PR head is checked out.
"""

import os
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
WORKFLOW = ROOT / ".github/workflows/ops-claude-review.yml"
STEP = "Install the pinned Claude Code"
CUTOFF = "2026-12-22T00:00:00Z"

NPM = """#!/bin/bash
printf '%s\\n' "$@" > "$RUNNER_TEMP/npm-args"
while [ $# -gt 0 ]; do [ "$1" = --prefix ] && prefix="$2"; shift; done
mkdir -p "$prefix/bin"
printf '#!/bin/bash\\necho "%s (Claude Code)"\\n' "$INSTALLED" > "$prefix/bin/claude"
chmod +x "$prefix/bin/claude"
"""


def workflow():
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def steps_and_version():
    doc = workflow()
    for job in doc["jobs"].values():
        steps = job.get("steps", [])
        if any(s.get("name") == STEP for s in steps):
            env = {**(doc.get("env") or {}), **(job.get("env") or {})}
            return steps, env["CLAUDE_CODE_VERSION"]
    raise AssertionError(f"no job has the step {STEP!r}")


def install(tmp_path, installed=None, cutoff_rc=0):
    steps, version = steps_and_version()
    step = next(s for s in steps if s.get("name") == STEP)
    stubs = tmp_path / "stubs"
    stubs.mkdir()
    for name, body in {
        "python3": f"#!/bin/bash\necho {CUTOFF}\nexit {cutoff_rc}\n",
        "npm": NPM,
        "node": "#!/bin/bash\nexit 0\n",
    }.items():
        (stubs / name).write_text(body, encoding="utf-8")
        (stubs / name).chmod(0o755)
    env = {
        "PATH": f"{stubs}{os.pathsep}/usr/bin{os.pathsep}/bin",
        "RUNNER_TEMP": str(tmp_path),
        "CLAUDE_CODE_VERSION": version,
        "INSTALLED": installed or version,
    }
    result = subprocess.run(
        ["bash", "-e", "-c", step["run"]],
        env=env,
        cwd=tmp_path,
        capture_output=True,
        text=True,
        check=False,
    )
    args = tmp_path / "npm-args"
    return (
        result.returncode,
        args.read_text(encoding="utf-8").splitlines() if args.exists() else None,
        version,
    )


def test_the_pinned_version_is_installed_under_the_release_age_cutoff(tmp_path):
    rc, args, version = install(tmp_path)
    assert rc == 0
    assert args[args.index("--before") + 1] == CUTOFF
    assert f"@anthropic-ai/claude-code@{version}" in args
    assert "--ignore-scripts" in args


@pytest.mark.parametrize("installed", ["2.1.217", "2.1.3540"])
def test_another_installed_version_fails_the_step(tmp_path, installed):
    rc, args, _ = install(tmp_path, installed=installed)
    assert args is not None
    assert rc != 0


def test_no_cutoff_no_install(tmp_path):
    rc, args, _ = install(tmp_path, cutoff_rc=1)
    assert rc != 0
    assert args is None


def test_the_install_stands_before_the_pr_head_and_its_binary_is_the_one_used():
    steps, _ = steps_and_version()
    names = [s.get("name") for s in steps]
    assert names.index(STEP) < names.index("Checkout PR head")
    used = [
        s["with"]["path_to_claude_code_executable"]
        for s in steps
        if "path_to_claude_code_executable" in (s.get("with") or {})
    ]
    assert used
    assert set(used) == {"${{ runner.temp }}/claude-cli/bin/claude"}

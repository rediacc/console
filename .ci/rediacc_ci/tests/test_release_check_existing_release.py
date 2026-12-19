"""`rediacc_ci.release.check_existing_release` against its bash twin.

TWO EXTERNAL CALLS, TWO DIFFERENT FIXTURE STRATEGIES. `git fetch`/`git tag -l` run against a REAL git remote -- a disposable local bare repo this test creates and points `origin` at, never GitHub -- so both sides exercise the real git binary end to end. The manifest read is faked on PATH with a `curl` (PREPENDED, same reasoning as the `curl` fakes in the manifest siblings: `git` must keep
resolving normally). The twin asked `gh release view`; the port asks the R2 release manifests instead (operator ruling ASKED:2026-12-19T10:54Z), so the one differential case about an existing GitHub Release is gone and the golden record for it is no longer read. The manifest cases that have no twin answer live in `test_release_check_existing_release_reasons.py`.
"""

from __future__ import annotations

import os
import pathlib
import stat
import subprocess
import sys

from rediacc_ci.release import check_existing_release
from rediacc_ci.tests import differential as diff
from rediacc_ci.well_known import GH_REPO

TWIN = ".ci/scripts/release/check-existing-release.sh"
MODULE = "check_existing_release"

# Both invocations run with cwd set to a SCRATCH repo (so `git fetch`/`git tag` act on its `origin`, not this checkout), so the twin path and PYTHONPATH must be ABSOLUTE -- relative to this checkout, not to the scratch cwd.
_TWIN_ABS = str(pathlib.Path(diff.repo()) / TWIN)
_CI_ABS = str(pathlib.Path(diff.repo()) / ".ci")

FAKE_CURL_TEMPLATE = """#!{python}
import sys
url = sys.argv[-1]
answers = {answers!r}
for channel, (status, body) in answers.items():
    if url.endswith("/cli/" + channel + "/manifest.json"):
        sys.stdout.write(body + "\\n" + str(status))
        sys.exit(0)
sys.stderr.write("fake curl: no answer for " + url + "\\n")
sys.exit(6)
"""

# The manifests R2 serves when nothing is published past the versions the fixtures use.
NOTHING_NEWER = {
    "edge": (200, '{"version": "0.9.0"}'),
    "stable": (404, ""),
}


def _git(cwd: pathlib.Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


def _make_repo_with_origin(tmp_path: pathlib.Path, *, tags: list[str]) -> pathlib.Path:
    """A repo with a real `origin` remote (a local bare clone) carrying `tags`."""
    origin = tmp_path / "origin.git"
    origin.mkdir()
    _git(origin, "init", "-q", "--bare")

    work = tmp_path / "work"
    work.mkdir()
    _git(work, "init", "-q")
    _git(work, "config", "user.email", "test@example.com")
    _git(work, "config", "user.name", "Test")
    (work / "f.txt").write_text("x")
    _git(work, "add", "-A")
    _git(work, "commit", "-q", "-m", "seed")
    _git(work, "remote", "add", "origin", str(origin))
    for t in tags:
        _git(work, "tag", t)
    _git(work, "push", "-q", "origin", "HEAD", "--tags")

    repo = tmp_path / "repo"
    subprocess.run(["git", "clone", "-q", str(origin), str(repo)], check=True, capture_output=True)
    _git(repo, "config", "user.email", "test@example.com")
    _git(repo, "config", "user.name", "Test")
    return repo


def _make_fake_curl(
    tmp_path: pathlib.Path, answers: dict[str, tuple[int, str]] | None = None
) -> pathlib.Path:
    """A `curl` that answers `-w '\\n%{http_code}'` reads of `cli/<channel>/manifest.json` from `answers` and never touches a network."""
    bindir = tmp_path / "fakebin"
    bindir.mkdir(exist_ok=True)
    script = bindir / "curl"
    script.write_text(
        FAKE_CURL_TEMPLATE.format(python=sys.executable, answers=answers or NOTHING_NEWER)
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)
    return bindir


def run_both(
    repo: pathlib.Path, bindir: pathlib.Path, version: str
) -> tuple[tuple[int, str, str], tuple[int, str, str]]:
    path_with_fake = f"{bindir}:{os.environ.get('PATH', '/usr/bin:/bin')}"
    old_env = diff.env_for(VERSION=version, GITHUB_REPOSITORY=GH_REPO, PATH=path_with_fake)
    # The port reads no GITHUB_REPOSITORY any more, so its side runs without one.
    new_env = diff.env_for(
        VERSION=version,
        GITHUB_REPOSITORY=None,
        PATH=path_with_fake,
        PYTHONPATH=_CI_ABS,
        PYTHONDONTWRITEBYTECODE="1",
    )
    old = diff.twin_call(
        TWIN,
        ["bash"],
        lambda: diff.bash_streams("bash %s" % _TWIN_ABS, env=old_env, cwd=str(repo), timeout=30),
        work=(repo.parent,),
    )
    new = diff.bash_streams(
        "python3 -m rediacc_ci.release.%s" % MODULE, env=new_env, cwd=str(repo), timeout=30
    )
    return old, new


def test_an_existing_tag_is_refused_on_both_sides(tmp_path: pathlib.Path) -> None:
    repo = _make_repo_with_origin(tmp_path, tags=["v1.2.3"])
    bindir = _make_fake_curl(tmp_path)
    old, new = run_both(repo, bindir, "1.2.3")
    assert old == (
        1,
        "::error::Git tag v1.2.3 already exists. Aborting to prevent duplicate publish.\n",
        "",
    )
    assert new == old


def test_a_genuinely_new_version_is_available_on_both_sides(tmp_path: pathlib.Path) -> None:
    repo = _make_repo_with_origin(tmp_path, tags=["v0.9.0"])
    bindir = _make_fake_curl(tmp_path)
    old, new = run_both(repo, bindir, "1.2.3")
    assert old == (0, "Version v1.2.3 is available for publishing.\n", "")
    assert new == old


def test_a_fetch_that_fails_exits_clean_on_both_sides(tmp_path: pathlib.Path) -> None:
    """The one path neither side's happy-path fixture drives: `git fetch --tags` itself fails.

    Found by the W7P5-a real-run audit: the bash twin's `set -euo pipefail` exits immediately with `git fetch`'s own code and nothing extra.
    The un-caught `check=True` in the Python port raised a `CalledProcessError` and printed a ten-line traceback instead.
    Reproduced here by pointing `origin` at a path that no longer exists, which fails offline and deterministically -- no network, no GitHub.
    """
    repo = _make_repo_with_origin(tmp_path, tags=[])
    _git(repo, "remote", "set-url", "origin", str(tmp_path / "does-not-exist.git"))
    bindir = _make_fake_curl(tmp_path)
    old, new = run_both(repo, bindir, "1.2.3")
    assert old[0] != 0, "the fixture itself is broken: git fetch did not fail"
    assert new[0] == old[0], (old, new)
    assert old[1] == "", "the twin prints nothing on a fetch failure"
    # DELIBERATE DEVIATION (finding #60d1e3f): the port names the cause, since a refusal with no reason cost a production run.
    assert "git fetch --tags failed" in new[1]
    assert "does-not-exist.git" in new[1]


def test_missing_version_fails_the_same_way_reworded(tmp_path: pathlib.Path) -> None:
    repo = _make_repo_with_origin(tmp_path, tags=[])
    bindir = _make_fake_curl(tmp_path)
    path_with_fake = f"{bindir}:{os.environ.get('PATH', '/usr/bin:/bin')}"
    old_env = diff.env_for(GITHUB_REPOSITORY=GH_REPO, PATH=path_with_fake)
    new_env = diff.env_for(
        GITHUB_REPOSITORY=GH_REPO,
        PATH=path_with_fake,
        PYTHONPATH=_CI_ABS,
        PYTHONDONTWRITEBYTECODE="1",
    )
    old = diff.twin_call(
        TWIN,
        ["bash"],
        lambda: diff.bash_streams("bash %s" % _TWIN_ABS, env=old_env, cwd=str(repo), timeout=30),
        work=(repo.parent,),
    )
    new = diff.bash_streams(
        "python3 -m rediacc_ci.release.%s" % MODULE, env=new_env, cwd=str(repo), timeout=30
    )
    assert old[0] == 1
    assert new[0] == 1
    assert "VERSION" in old[2]
    assert "VERSION" in new[2]


# --- the manifest read: a transient fault is retried, a 404 is not, a persistent fault refuses ---


class _FakeCurl:
    """Scripted `curl` outcomes (rc, stdout, stderr), one per attempt, the last repeating. Patched in as `subprocess.run` for the curl calls only, with `time.sleep` recorded, so nothing touches the network or the clock."""

    def __init__(self, *outcomes):
        self.outcomes = list(outcomes)
        self.calls = []
        self.slept = []

    def install(self, monkeypatch, module):
        real_run = module.subprocess.run
        fake = self

        def run(args, **kw):
            if args[0] == "git" and args[1] in ("fetch", "tag"):
                return subprocess.CompletedProcess(args, 0, "", "")
            if args[0] != "curl":
                return real_run(args, **kw)
            fake.calls.append(list(args))
            rc, out, err = fake.outcomes[min(len(fake.calls), len(fake.outcomes)) - 1]
            return subprocess.CompletedProcess(args, rc, out, err)

        monkeypatch.setattr(module.subprocess, "run", run)
        monkeypatch.setattr(module.time, "sleep", fake.slept.append)
        monkeypatch.setenv("VERSION", "9.9.9")
        monkeypatch.delenv("GITHUB_REPOSITORY", raising=False)
        return module


def test_a_502_then_a_manifest_is_available(monkeypatch, capsys) -> None:
    fake = _FakeCurl((0, "\n502", ""), (0, '{"version": "9.9.8"}\n200', ""), (0, "\n404", ""))
    mod = fake.install(monkeypatch, check_existing_release)
    assert mod.main([]) == 0
    # edge: 502 then 200; stable: 404 (not retried)
    assert len(fake.calls) == 3
    assert fake.slept == [mod.RETRY_WAIT_S]
    assert "is available for publishing" in capsys.readouterr().out


def test_persistent_5xx_refuses_instead_of_calling_the_version_free(monkeypatch, capsys) -> None:
    fake = _FakeCurl((0, "\n502", ""))
    mod = fake.install(monkeypatch, check_existing_release)
    assert mod.main([]) == 1
    out = capsys.readouterr().out
    assert "Could not tell" in out
    assert "HTTP 502" in out
    assert "available" not in out
    # three attempts for each of the two channels, nothing swallowed
    assert len(fake.calls) == 2 * mod.ATTEMPTS


def test_a_404_is_not_retried(monkeypatch) -> None:
    fake = _FakeCurl((0, "\n404", ""))
    mod = fake.install(monkeypatch, check_existing_release)
    assert mod.main([]) == 0
    assert len(fake.calls) == 2
    assert fake.slept == []


def test_a_403_is_an_answer_not_a_fault_to_retry(monkeypatch, capsys) -> None:
    fake = _FakeCurl((0, "\n403", ""))
    mod = fake.install(monkeypatch, check_existing_release)
    assert mod.main([]) == 1
    assert "HTTP 403" in capsys.readouterr().out
    assert fake.slept == []

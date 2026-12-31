"""The conditions of the renet Go test job in ct-tests.yml, evaluated as GitHub does.

Two promises of that job are held here. One red Go test hides none of the test steps after it, and the job still ends red. And the k3s that two sandbox tests need reaches leg 1 whether the cache of the embed assets has it or not.
"""

import hashlib
import json
import pathlib
import re
import subprocess

import pytest

from rediacc_ci import paths, workflows

ROOT = paths.repo_root()
JOB = "test-renet-go"
GO_TESTS = "renet-tests"
LATER_TESTS = (
    "Test eBPF",
    "Test eBPF socket isolation (ebpf_e2e)",
    "Test renet repository (root-tagged)",
    "Test renet CSI driver (csi-sanity conformance)",
)
# The step that measures for minutes stands on the leg that has room, and its program is installed there too.
LEG_OF = {"Test eBPF socket isolation (ebpf_e2e)": 3}
MEASURES_WITH = "Install iperf3 for the netaudit budget tests"
TAKE = "Take the k3s out of the embed assets"
FETCH = "Fetch the k3s that the cache does not have"

TOKEN = re.compile(r"\s*(?:(&&|\|\||==|!=|!|\(|\))|'([^']*)'|([A-Za-z_][\w.-]*)(\(\))?|(\d+))")


def _steps() -> list[dict]:
    job = workflows.load_workflow(ROOT / ".github" / "workflows" / "ct-tests.yml").job(JOB)
    assert job is not None
    return job.raw["steps"]


def _step(name: str) -> dict:
    found = [step for step in _steps() if step.get("name") == name]
    assert len(found) == 1, name
    return found[0]


class _Reader:
    """The value of a condition, read as GitHub binds it: `!`, then a comparison, then `&&`, then `||`."""

    def __init__(self, words: list[tuple[str, object]]) -> None:
        self.words = [*words, ("end", None)]

    def _takes(self, *signs: str) -> str | None:
        kind, sign = self.words[0]
        if kind != "sign" or sign not in signs:
            return None
        self.words.pop(0)
        return str(sign)

    def whole(self) -> object:
        value = self._any()
        assert self.words[0][0] == "end", "cannot read on at %r" % (self.words[0][1],)
        return value

    def _any(self) -> object:
        value = self._all()
        while self._takes("||"):
            other = self._all()
            value = value or other
        return value

    def _all(self) -> object:
        value = self._compared()
        while self._takes("&&"):
            other = self._compared()
            value = value and other
        return value

    def _compared(self) -> object:
        value = self._one()
        while sign := self._takes("==", "!="):
            value = (value == self._one()) is (sign == "==")
        return value

    def _one(self) -> object:
        if self._takes("!"):
            return not self._one()
        if self._takes("("):
            value = self._any()
            assert self._takes(")"), "a bracket stays open"
            return value
        kind, value = self.words.pop(0)
        assert kind == "value", "a value is missing before %r" % (value,)
        return value


def holds(
    condition: str | None, facts: dict[str, object], *, failed=False, cancelled=False
) -> bool:
    """Whether a step runs. As on GitHub, one that names no status function runs only while nothing has failed."""
    text = str(condition or "true").strip()
    text = text[3:-2] if text.startswith("${{") else text
    status = {
        "cancelled": cancelled,
        "failure": failed and not cancelled,
        "success": not failed and not cancelled,
        "always": True,
    }
    words: list[tuple[str, object]] = []
    at, named = 0, False
    while text[at:].strip():
        match = TOKEN.match(text, at)
        assert match, "cannot read %r" % text[at:]
        sign, quoted, name, call, number = match.groups()
        at = match.end()
        if sign:
            words.append(("sign", sign))
        elif call:
            named = True
            words.append(("value", status[name]))
        elif name and name != "true":
            assert name in facts, "no fact for %s" % name
            words.append(("value", facts[name]))
        elif name:
            words.append(("value", True))
        else:
            words.append(("value", int(number) if number else quoted))
    result = bool(_Reader(words).whole())
    return result and (named or status["success"])


def _after_go_tests(outcome: str, shard: int = 1) -> dict[str, object]:
    return {"matrix.shard": shard, "steps.%s.outcome" % GO_TESTS: outcome}


def test_the_evaluator_knows_the_implicit_success():
    assert holds("matrix.shard == 1", {"matrix.shard": 1})
    assert not holds("matrix.shard == 1", {"matrix.shard": 1}, failed=True)
    assert not holds(None, {}, failed=True)
    assert holds("${{ always() }}", {}, failed=True, cancelled=True)
    assert not holds("${{ !cancelled() && 'a' != 'a' }}", {})


def test_the_evaluator_binds_as_github_does():
    assert holds("true || true && 'a' == 'b'", {})
    assert not holds("(true || true) && 'a' == 'b'", {})
    assert holds("!('a' == 'b') && !(1 != 1)", {})
    for broken in ("(true", "true ==", "true true", "&& true"):
        with pytest.raises(AssertionError):
            holds(broken, {})


@pytest.mark.parametrize("name", LATER_TESTS)
def test_a_red_go_test_hides_no_later_test(name):
    condition, leg = _step(name)["if"], LEG_OF.get(name, 1)
    assert holds(condition, _after_go_tests("success", leg))
    assert holds(condition, _after_go_tests("failure", leg), failed=True)
    for other in {1, 2, 3} - {leg}:
        assert not holds(condition, _after_go_tests("success", other))
    assert not holds(condition, _after_go_tests("skipped", leg), failed=True), (
        "a red setup ran no Go test"
    )
    assert not holds(condition, _after_go_tests("cancelled", leg), cancelled=True)


def test_the_program_that_measures_is_on_the_leg_that_measures():
    condition = _step(MEASURES_WITH)["if"]
    assert [leg for leg in (1, 2, 3) if holds(condition, {"matrix.shard": leg})] == [
        LEG_OF["Test eBPF socket isolation (ebpf_e2e)"]
    ]


def test_every_test_step_behind_the_go_tests_is_listed():
    steps = _steps()
    at = next(i for i, step in enumerate(steps) if step.get("id") == GO_TESTS)
    assert tuple(step["name"] for step in steps[at + 1 :] if "run" in step) == LATER_TESTS


def test_the_job_still_ends_red():
    assert not [step for step in _steps() if step.get("continue-on-error")]


@pytest.mark.parametrize("stager", ["success", "failure", "skipped", "cancelled"])
@pytest.mark.parametrize("hit", ["true", "false"])
def test_the_leg_of_cmd_renet_gets_the_k3s_one_way_or_the_other(stager, hit):
    steps = _steps()
    restore = next(step for step in steps if step.get("id") == "embed-cache")
    assert "fail-on-cache-miss" not in restore["with"], (
        "a miss would keep the Go tests from running"
    )
    facts: dict[str, object] = {"matrix.shard": 3, "needs.renet-embed-assets.result": stager}
    ran = holds(restore["if"], facts)
    facts["steps.embed-cache.outputs.cache-hit"] = hit if ran else ""
    ways = [name for name in (TAKE, FETCH) if holds(_step(name).get("if"), facts)]
    assert ways == [TAKE if ran and hit == "true" else FETCH]


def test_the_leg_that_gets_the_k3s_is_the_one_of_cmd_renet():
    manifest = paths.from_root(".ci", "config", "shards", "test-renet-go.json")
    legs = json.loads(manifest.read_text(encoding="utf-8"))["legs"]
    assert [leg["index"] for leg in legs if "github.com/rediacc/renet/cmd/renet" in leg["ids"]] == [
        3
    ]


@pytest.mark.parametrize("leg", [1, 2])
def test_the_other_legs_get_none(leg):
    facts = {"matrix.shard": leg, "steps.embed-cache.outputs.cache-hit": ""}
    assert not holds(_step(TAKE)["if"], facts)
    assert not holds(_step(FETCH)["if"], facts)


def _fetch(tmp_path: pathlib.Path, *, right_hash: bool) -> tuple[int, pathlib.Path, str]:
    """Runs the step against a lock file that names a file of this test."""
    release = tmp_path / "release"
    release.write_bytes(b"the k3s of a test\n")
    digest = hashlib.sha256(release.read_bytes() if right_hash else b"another file").hexdigest()
    lock = tmp_path / "private" / "renet" / "embed-assets.lock.json"
    lock.parent.mkdir(parents=True)
    arch = {"url": release.as_uri(), "sha256": digest}
    lock.write_text(json.dumps({"components": {"k3s": {"arches": {"amd64": arch}}}}))
    given = tmp_path / "github_env"
    given.touch()
    step = _step(FETCH)
    assert step["shell"] == "bash", "GitHub adds pipefail only to a named bash"
    script = ["env", "RUNNER_TEMP=%s" % tmp_path, "GITHUB_ENV=%s" % given]
    script += ["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", step["run"]]
    run = subprocess.run(script, cwd=tmp_path, capture_output=True, text=True, check=False)
    return run.returncode, tmp_path / "k3s.zst", given.read_text()


def test_the_fetched_k3s_is_packed_and_named(tmp_path):
    code, packed, given = _fetch(tmp_path, right_hash=True)
    assert code == 0
    assert given == "RENET_TEST_K3S=%s\n" % packed
    plain = subprocess.run(["zstd", "-dqc", str(packed)], capture_output=True, check=True)
    assert plain.stdout == b"the k3s of a test\n"


def test_a_file_with_another_hash_is_refused(tmp_path):
    code, packed, given = _fetch(tmp_path, right_hash=False)
    assert (code != 0, packed.exists(), given) == (True, False, "")

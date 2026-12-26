"""rediacc_ci.ops.k8s_conformance against fake rdc, kubectl and sonobuoy executables on PATH."""

import io
import json
import os
import pathlib
import stat
import tarfile

import pytest

from rediacc_ci.ops import k8s_conformance as kc

FAKE = """#!/bin/sh
echo "$(basename "$0") $*" >> "$FAKE_LOG"
case "$(basename "$0") $1 $2" in
  "rdc cluster kubeconfig") echo "export KUBECONFIG='/tmp/fake-kubeconfig'" ;;
  "kubectl get nodes") cat "$FAKE_NODES" ;;
  "kubectl get --raw") echo '{"major":"1","minor":"37+","gitVersion":"v1.37.2+k3s1"}' ;;
  "sonobuoy version --short") echo "v$FAKE_SONOBUOY_VERSION" ;;
  "sonobuoy status --json") [ -n "$FAKE_HANG" ] && exec sleep 15; cat "$FAKE_STATUS" ;;
  "sonobuoy retrieve "*) cp "$FAKE_TARBALL" "$2/results.tar.gz"; echo "$2/results.tar.gz" ;;
  "sonobuoy delete --wait") [ -n "$FAKE_DELETE_FAILS" ] && { echo "delete broke" >&2; exit 1; }; true ;;
esac
exit 0
"""

JUNIT = """<testsuite name="Kubernetes e2e suite" tests="4" failures="{failed}">
<testcase name="a"/><testcase name="b"/><testcase name="c"><skipped/></testcase>
{extra}</testsuite>"""


def node(ready: bool) -> dict:
    return {"status": {"conditions": [{"type": "Ready", "status": "True" if ready else "False"}]}}


def tarball(path: pathlib.Path, failed: bool, junit: str | None = None) -> pathlib.Path:
    extra = (
        '<testcase name="d"><failure>boom</failure></testcase>'
        if failed
        else '<testcase name="d"/>'
    )
    files = {
        "e2e.log": b"log line\n",
        "junit_01.xml": (junit or JUNIT.format(failed=int(failed), extra=extra)).encode(),
    }
    with tarfile.open(path, "w:gz") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo(str(kc.RESULTS_DIR / name))
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return path


@pytest.fixture
def lab(tmp_path, monkeypatch):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name in ("rdc", "kubectl", "sonobuoy"):
        exe = bin_dir / name
        exe.write_text(FAKE)
        exe.chmod(exe.stat().st_mode | stat.S_IEXEC)
    log = tmp_path / "log"
    log.write_text("")
    nodes = tmp_path / "nodes.json"
    nodes.write_text(json.dumps({"items": [node(True), node(True), node(True)]}))
    status = tmp_path / "status.json"
    status.write_text('{"status":"complete"}')
    monkeypatch.setenv("PATH", "%s%s%s" % (bin_dir, os.pathsep, os.environ["PATH"]))
    monkeypatch.setenv("FAKE_LOG", str(log))
    monkeypatch.setenv("FAKE_NODES", str(nodes))
    monkeypatch.setenv("FAKE_STATUS", str(status))
    monkeypatch.setenv("FAKE_TARBALL", str(tarball(tmp_path / "t.tar.gz", failed=False)))
    monkeypatch.setenv("FAKE_SONOBUOY_VERSION", kc.SONOBUOY_VERSION)
    monkeypatch.delenv("FAKE_DELETE_FAILS", raising=False)
    monkeypatch.delenv("FAKE_HANG", raising=False)
    return tmp_path


def calls(lab) -> list[str]:
    return (lab / "log").read_text().splitlines()


def go(lab, **kw) -> int:
    return kc.run("cc-lab", lab / "out", interval=0, sleep=lambda _s: None, **kw)


def test_green_run_pins_argv_and_collects_artifacts(lab, capsys):
    assert go(lab) == 0
    seen = calls(lab)
    assert seen[:6] == [
        "rdc cluster kubeconfig cc-lab",
        "kubectl get nodes -o json",
        "kubectl get --raw /version",
        "sonobuoy version --short",
        "sonobuoy run --mode=certified-conformance",
        "sonobuoy status --json",
    ]
    assert seen[6].startswith("sonobuoy retrieve ")
    assert seen[7:] == ["sonobuoy delete --wait"]
    dest = lab / "out" / "v1.37" / "rediacc"
    assert sorted(p.name for p in dest.iterdir()) == ["e2e.log", "junit_01.xml"]
    assert "3 passed, 0 failed, 1 skipped" in capsys.readouterr().out


def test_fewer_than_two_ready_nodes_is_refused_before_any_run(lab):
    (lab / "nodes.json").write_text(json.dumps({"items": [node(True), node(False)]}))
    with pytest.raises(kc.ConformanceError) as err:
        go(lab)
    assert err.value.code == kc.EXIT_REFUSED
    assert not any(c.startswith("sonobuoy") for c in calls(lab))


def test_timeout_deletes_the_run_and_exits_timeout(lab):
    (lab / "status.json").write_text('{"status":"running"}')
    with pytest.raises(kc.ConformanceError) as err:
        go(lab, timeout_minutes=0)
    assert err.value.code == kc.EXIT_TIMEOUT
    assert calls(lab)[-1] == "sonobuoy delete --wait"


def test_poll_continues_until_complete(lab):
    (lab / "status.json").write_text('{"status":"running"}')
    seen = []

    def sleep(_s):
        seen.append(1)
        (lab / "status.json").write_text('{"status":"complete"}')

    assert kc.run("cc-lab", lab / "out", interval=5, sleep=sleep) == 0
    assert seen == [1]


def test_failed_test_exits_non_zero_and_still_deletes(lab, monkeypatch):
    monkeypatch.setenv("FAKE_TARBALL", str(tarball(lab / "bad.tar.gz", failed=True)))
    assert go(lab) == kc.EXIT_FAILED
    assert calls(lab)[-1] == "sonobuoy delete --wait"


def test_failed_run_status_deletes(lab):
    (lab / "status.json").write_text('{"status":"failed"}')
    with pytest.raises(kc.ConformanceError):
        go(lab)
    assert calls(lab)[-1] == "sonobuoy delete --wait"


def test_unpinned_sonobuoy_is_refused(lab, monkeypatch):
    monkeypatch.setenv("FAKE_SONOBUOY_VERSION", "0.1.0")
    with pytest.raises(kc.ConformanceError) as err:
        go(lab)
    assert err.value.code == kc.EXIT_REFUSED
    assert "sonobuoy run --mode=certified-conformance" not in calls(lab)


def test_missing_results_in_tarball_deletes_and_fails(lab, monkeypatch):
    empty = lab / "empty.tar.gz"
    tarfile.open(empty, "w:gz").close()
    monkeypatch.setenv("FAKE_TARBALL", str(empty))
    with pytest.raises(kc.ConformanceError):
        go(lab)
    assert calls(lab)[-1] == "sonobuoy delete --wait"


def test_cleanup_failure_after_a_green_run_fails_the_run(lab, monkeypatch):
    monkeypatch.setenv("FAKE_DELETE_FAILS", "1")
    with pytest.raises(kc.ConformanceError, match="delete"):
        go(lab)


def test_parse_junit_counts_error_as_failure(tmp_path):
    f = tmp_path / "j.xml"
    f.write_text(
        "<testsuites><testsuite><testcase/><testcase><error/></testcase><testcase><skipped/></testcase></testsuite></testsuites>"
    )
    assert kc.parse_junit(f) == kc.Counts(1, 1, 1)


def test_main_maps_refusal_to_exit_code(lab, capsys):
    (lab / "nodes.json").write_text(json.dumps({"items": [node(True)]}))
    assert kc.main(["cc-lab", "--out-root", str(lab / "out")]) == kc.EXIT_REFUSED
    assert "Ready node" in capsys.readouterr().err


def test_a_junit_with_no_testcases_is_not_a_green_run(lab, monkeypatch):
    """Zero testcases means nothing ran; it fails, names why, and still deletes the run. Control: the green run above has 4."""
    empty = tarball(lab / "none.tar.gz", failed=False, junit="<testsuite/>")
    monkeypatch.setenv("FAKE_TARBALL", str(empty))
    with pytest.raises(kc.ConformanceError, match="no testcases") as err:
        go(lab)
    assert err.value.code == kc.EXIT_FAILED
    assert calls(lab)[-1] == "sonobuoy delete --wait"


def test_a_hung_call_times_out_and_the_run_is_still_deleted(lab, monkeypatch):
    """A sonobuoy or kubectl call that never returns is a timeout, not an endless wait; control: a quick call is untouched (the green run)."""
    monkeypatch.setenv("FAKE_HANG", "1")
    monkeypatch.setattr(kc, "CALL_TIMEOUT_S", 0.5)
    with pytest.raises(kc.ConformanceError, match=r"timed out after 0\.5 s") as err:
        go(lab)
    assert err.value.code == kc.EXIT_TIMEOUT
    assert calls(lab)[-1] == "sonobuoy delete --wait"

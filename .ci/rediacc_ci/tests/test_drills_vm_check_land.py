"""An unpinned vm:check is refused while a land moves its checkout (operator ruling #de3281fb, 2026-12-21).

On 2026-12-21 an unpinned `npm run vm:check -- --changed` in the main checkout ran beside a land-queue batch: the batch picked commits into the checkout mid-run, every later `rdc.sh` call found its build stamp stale and waited 600 s on the prepare lock, and the receipt would have named the tree read once at the start while later calls built moved code. A pinned run (`--commit`) builds only the kept clone and is never refused.
"""

from __future__ import annotations

import contextlib
import fcntl
import io
import json
import os
import subprocess
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.dev import land_phase, land_queue
from rediacc_ci.drills import vm_check
from rediacc_ci.tests.test_drills_vm_check import (
    ADIGEST,
    DIGEST,
    NET,
    STUB_EXTRA,
    FakeAccount,
    _pinned_run,
    lock_is_free,
    make_world,
    stub_u1,
)

if TYPE_CHECKING:
    import pathlib

LAND = "a land holds /x/.git/rediacc-land.lock (pid 1, batch:a,b)"


def _unpinned(tmp_path: pathlib.Path, **extra: Any) -> tuple[int, Any]:
    world = make_world(tmp_path)
    rc = vm_check.main(
        ["--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=io.StringIO(),
        environ={
            "HOME": str(tmp_path / "home"),
            "PATH": os.environ.get("PATH", ""),
            "VM_NET_BASE": NET,
        },
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
        **extra,
    )
    return rc, world


def test_an_unpinned_run_under_a_land_is_refused_before_any_work(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    rc, world = _unpinned(tmp_path, land_fn=lambda _live: LAND)
    assert rc == vm_check.EXIT_LAND_RUNNING == 2
    assert world.calls == []
    assert lock_is_free(tmp_path)
    said = capsys.readouterr()
    text = said.out + said.err
    assert "REFUSED" in text
    assert LAND in text
    assert "./run.sh worktree proof cycle --me <me> --at green --targets vm" in text
    assert "npm run vm:check -- --commit <sha>" in text


def test_an_unpinned_run_with_no_land_proceeds(tmp_path: pathlib.Path) -> None:
    rc, world = _unpinned(tmp_path, land_fn=lambda _live: None)
    assert rc == vm_check.EXIT_VERIFIED
    assert world.calls


def test_an_unreadable_land_reading_lets_the_run_through(tmp_path: pathlib.Path) -> None:
    def blind(_live: pathlib.Path) -> str | None:
        raise OSError("git rev-parse timed out")

    rc, world = _unpinned(tmp_path, land_fn=blind)
    assert rc == vm_check.EXIT_VERIFIED
    assert world.calls


def test_a_pinned_run_under_a_land_proceeds(tmp_path: pathlib.Path) -> None:
    asked: list[pathlib.Path] = []

    def land(live: pathlib.Path) -> str:
        asked.append(live)
        return LAND

    rc, out, world, _live, _clone = _pinned_run(tmp_path, land_fn=land)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.rdc_calls()
    assert asked == []


# --------------------------------------------------------------------------- land_in_progress against a real git common dir


@pytest.fixture
def repo(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "live"
    root.mkdir()
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    return root


def test_no_land_reads_as_none(repo: pathlib.Path) -> None:
    assert vm_check.land_in_progress(repo) is None


def test_a_live_land_lock_reads_as_a_land(repo: pathlib.Path) -> None:
    # The land verb's own pid always reads as a live holder (`land_preflight.land_holder_alive`).
    (repo / ".git" / land_phase.LOCK_NAME).write_text(
        "%d batch:a,b\n" % os.getpid(), encoding="utf-8"
    )
    why = vm_check.land_in_progress(repo)
    assert why is not None
    assert "batch:a,b" in why


def test_a_stale_land_lock_reads_as_none(repo: pathlib.Path) -> None:
    (repo / ".git" / land_phase.LOCK_NAME).write_text("999999999 lease-x\n", encoding="utf-8")
    assert vm_check.land_in_progress(repo) is None


def test_a_landing_in_its_check_phase_reads_as_a_land(repo: pathlib.Path) -> None:
    marker = land_phase.enter_check(repo, "lease-y")
    try:
        why = vm_check.land_in_progress(repo)
    finally:
        land_phase.leave_check(marker)
    assert why is not None
    assert "lease-y" in why


@contextlib.contextmanager
def _drainer(common: pathlib.Path):
    with open(common / land_queue.DRAINER_LOCK, "a+") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def _queue(common: pathlib.Path, *events: dict[str, Any]) -> None:
    (common / land_queue.QUEUE).write_text(
        "".join(json.dumps(ev) + "\n" for ev in events), encoding="utf-8"
    )


def test_a_running_queue_batch_reads_as_a_land(repo: pathlib.Path) -> None:
    common = repo / ".git"
    _queue(common, {"event": "enqueue", "n": 7, "ids": ["a"]}, {"event": "start", "n": 7})
    with _drainer(common):
        why = vm_check.land_in_progress(repo)
    assert why is not None
    assert "batch 7" in why


def test_a_queue_batch_with_its_result_or_no_drainer_reads_as_none(repo: pathlib.Path) -> None:
    common = repo / ".git"
    _queue(common, {"event": "enqueue", "n": 7, "ids": ["a"]}, {"event": "start", "n": 7})
    # A started entry with no live drainer is a dead drainer's, closed by the next one.
    assert vm_check.land_in_progress(repo) is None
    _queue(
        common,
        {"event": "enqueue", "n": 7, "ids": ["a"]},
        {"event": "start", "n": 7},
        {"event": "batch", "n": 7, "rc": 0},
    )
    with _drainer(common):
        assert vm_check.land_in_progress(repo) is None


def test_main_reads_the_land_by_default(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    world = make_world(tmp_path)
    subprocess.run(["git", "init", "-q", str(world.root)], check=True)
    (world.root / ".git" / land_phase.LOCK_NAME).write_text(
        "%d lease-z\n" % os.getpid(), encoding="utf-8"
    )
    rc = vm_check.main(
        ["--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=io.StringIO(),
        environ={"HOME": str(tmp_path / "home"), "VM_NET_BASE": NET},
    )
    assert rc == vm_check.EXIT_LAND_RUNNING
    assert world.calls == []
    assert "lease-z" in "".join(capsys.readouterr())

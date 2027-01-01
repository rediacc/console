"""`rediacc_ci.proxies.go_unit` against its bash twin `.ci/scripts/test/proxies/proxy-go-unit.sh` (gate `check:ci-proxy-go-unit`, `package.json:388`).

Sibling of `test_proxies_linux_packages.py`; see that file for why the two invocations are compared byte for byte rather than as a finding set.

ONE CASE DRIVES THE REAL `private/renet` (57 packages, ~12 s per side with a warm build cache -- was 60 before the fifth exclusion alternative). The rest use a SYNTHETIC module with no external dependencies, because the real one is 947 MB and because the interesting branches -- an empty candidate set, an exclusion that swallows everything, a package excluded on nothing but a
`testutil.` mention -- cannot be produced by asking the real tree nicely.

K=5 LEDGER: the ledger (deleted in commit:936280cd35), re-recorded
2026-09-10 after the fifth (`Getuid`) exclusion alternative landed -- a real gap this time, not only a documentation fix: `pkg/storage` (and the `os.Getuid()`-gated `pkg/repository`, `pkg/filesystem`) used to sit in the
non-root subset and hard-fail under `CI=true`.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.proxies import go_unit
from rediacc_ci.tests import differential as diff

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
TWIN_REL = ".ci/scripts/test/proxies/proxy-go-unit.sh"
PORT_REL = ".ci/rediacc_ci/proxies/go_unit.py"
PORT_MODULE = "rediacc_ci.proxies.go_unit"
TWIN = ROOT / TWIN_REL
RENET = "private/renet"

FIXTURE_FILES = (
    TWIN_REL,
    ".ci/scripts/test/proxies/proxy-lib.sh",
    ".ci/rediacc_ci/__init__.py",
    # the port's `__main__` block refuses an unknown argument through the shared parser first
    ".ci/rediacc_ci/quality/__init__.py",
    ".ci/rediacc_ci/quality/gate_args.py",
    ".ci/rediacc_ci/core/__init__.py",
    ".ci/rediacc_ci/core/proxyx.py",
    ".ci/rediacc_ci/proxies/__init__.py",
    PORT_REL,
)

GO_MOD = "module scratch/renet\n\ngo 1.22\n"

PLAIN = {
    f"{RENET}/pkg/alpha/alpha.go": "package alpha\n\nfunc A() int { return 1 }\n",
    f"{RENET}/pkg/alpha/alpha_test.go": (
        'package alpha\n\nimport "testing"\n\nfunc TestA(t *testing.T) '
        '{ if A() != 1 { t.Fatal("no") } }\n'
    ),
    f"{RENET}/pkg/beta/beta.go": "package beta\n\nfunc B() int { return 2 }\n",
    f"{RENET}/pkg/beta/beta_test.go": (
        'package beta\n\nimport "testing"\n\nfunc TestB(t *testing.T) '
        '{ if B() != 2 { t.Fatal("no") } }\n'
    ),
    f"{RENET}/pkg/notests/notests.go": "package notests\n\nfunc N() int { return 0 }\n",
}
# Genuinely privileged: the FIRST alternative of the exclusion grep.
PRIV = {
    f"{RENET}/pkg/priv/priv.go": "package priv\n\nfunc P() int { return 3 }\n",
    f"{RENET}/pkg/priv/priv_test.go": (
        'package priv\n\nimport (\n\t"os"\n\t"testing"\n)\n\nfunc TestP(t *testing.T) {\n'
        '\tif os.Geteuid() != 0 {\n\t\tt.Skip("root only")\n\t}\n}\n'
    ),
}
# THE OVER-EXCLUSION: no Geteuid, no RequireRoot, only a `testutil.` mention.
TU = {
    f"{RENET}/pkg/tu/tu.go": "package tu\n\nfunc T() int { return 4 }\n",
    f"{RENET}/pkg/tu/tu_test.go": (
        'package tu\n\nimport "testing"\n\n'
        "// A helper named testutil.TempDir would live here; the NAME alone is what\n"
        "// the exclusion grep sees, privileged or not.\n"
        'func TestT(t *testing.T) { _ = "testutil.TempDir"; if T() != 4 { t.Fatal("no") } }\n'
    ),
}
# THE FIFTH ALTERNATIVE'S OWN CLASS: `os.Getuid()`, the real idiom `pkg/storage` uses, matching neither `Geteuid` nor `RequireRoot` nor `testutil.`.
GU = {
    f"{RENET}/pkg/gu/gu.go": "package gu\n\nfunc G() int { return 5 }\n",
    f"{RENET}/pkg/gu/gu_test.go": (
        'package gu\n\nimport (\n\t"os"\n\t"testing"\n)\n\nfunc TestG(t *testing.T) {\n'
        '\tif os.Getuid() != 0 {\n\t\tt.Skip("root only")\n\t}\n}\n'
    ),
}

pytestmark = pytest.mark.skipif(
    shutil.which("go") is None,
    reason="go absent; both sides would report 77, proving nothing",
)


def build_fixture(
    tmp_path: pathlib.Path,
    *,
    files: dict[str, str] | None = None,
    go_mod: str = GO_MOD,
    port_source: str | None = None,
) -> pathlib.Path:
    fixture = tmp_path / "fixture"
    for rel in FIXTURE_FILES:
        dst = fixture / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if not (ROOT / rel).exists():
            continue  # the retired twin and its library: only a recording run copies them
        dst.write_bytes((ROOT / rel).read_bytes())
    if (fixture / TWIN_REL).exists():
        (fixture / TWIN_REL).chmod(0o755)
    if port_source is not None:
        (fixture / PORT_REL).write_text(port_source, encoding="utf-8")
    (fixture / RENET).mkdir(parents=True, exist_ok=True)
    (fixture / RENET / "go.mod").write_text(go_mod, encoding="utf-8")
    for rel, text in (files if files is not None else {**PLAIN, **PRIV, **TU}).items():
        dst = fixture / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(text, encoding="utf-8")
    (fixture / RENET / "pkg").mkdir(parents=True, exist_ok=True)
    return fixture


# ONE BUILD CACHE PER SESSION (PLAN-ciquick-cpu.md W18). Each fixture used to carry its own `.gocache`, so every `go test` over a synthetic module rebuilt the standard library packages `testing` pulls in, once per side per case. The build cache is safe to share between concurrent `go` processes and holds compiled packages only: both sides run `go test -count=1`, so no
# TEST RESULT is ever served from it, and the byte-for-byte comparison of the two sides cannot see the difference.
_GOCACHE: dict[str, str] = {}


@pytest.fixture(scope="session", autouse=True)
def _shared_gocache(tmp_path_factory: pytest.TempPathFactory) -> None:
    # A cache directory kept under `.ci/cache` (ignored by git) outlives the session, so a second run starts warm; it holds compiled packages keyed by their content, which is what makes sharing it safe. A fresh checkout starts cold and the warm-up below pays once.
    cache = ROOT / ".ci" / "cache" / "proxies-go-unit-gocache"
    cache.mkdir(parents=True, exist_ok=True)
    _GOCACHE["dir"] = str(cache)
    _prewarm_gocache(tmp_path_factory.mktemp("gowarm"))


def _prewarm_gocache(work: pathlib.Path) -> None:
    """Compile the standard library packages `go test` pulls in ONCE, here, in the session's shared setup. Measured 2026-11-29: the first fixture case over a cold cache cost 18 s of CPU in `go test` (parallel compiles of `testing` and its dependencies), and the next ones 2 s; the cost belongs to the cache, not to whichever case ran first. A failed warm-up changes nothing: the cases then build for themselves."""
    if shutil.which("go") is None:
        return
    (work / "go.mod").write_text("module warm\n\ngo 1.21\n", encoding="utf-8")
    (work / "warm_test.go").write_text(
        'package warm\n\nimport "testing"\n\nfunc TestWarm(t *testing.T) {}\n', encoding="utf-8"
    )
    env = {**os.environ, "GOCACHE": _GOCACHE["dir"], "GOFLAGS": "-mod=mod", "HOME": str(work)}
    try:
        subprocess.run(
            ["go", "test", "-count=1", "./..."],
            cwd=work,
            env=env,
            capture_output=True,
            check=False,
            timeout=600,
        )
    except (subprocess.TimeoutExpired, OSError) as exc:
        # A hung or unlaunchable warm-up is the same "changes nothing" as a failed one: the session autouse fixture must not error every case in the module. It is said once, so a go build that costs the full timeout on every session is not silent (review 0c6f1a63.1).
        print("go cache warm-up abandoned: %s" % type(exc).__name__, file=sys.stderr)
        return


# On an agent's PATH `go` is the shim of `go_lease.py`, which prints a waiting line on stderr while no core token is free, and that line then differs from the recorded output. The run around this test already holds its cores, so the children say so and the shim takes this width without waiting.
CORES_HELD = {"CI_CORE_LEASE_HELD": "1", "CI_RUNNER_CORES": "2"}


def _env(fixture: pathlib.Path, path: str | None = None) -> dict[str, str]:
    home = fixture / ".home"
    home.mkdir(parents=True, exist_ok=True)
    return {
        "PATH": path if path is not None else os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(home),
        "LC_ALL": "C",
        "LANG": "C",
        "GOCACHE": _GOCACHE["dir"],
        "GOFLAGS": "-mod=mod",
        "PYTHONPATH": str(fixture / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        **CORES_HELD,
    }


def run_both(
    fixture: pathlib.Path, *args: str, path: str | None = None
) -> tuple[subprocess.CompletedProcess[str], subprocess.CompletedProcess[str]]:
    env = _env(fixture, path)
    kwargs: diff.RunKwargs = {"env": env, "cwd": str(fixture), "capture_output": True, "text": True}
    old = diff.twin_result(
        TWIN_REL,
        [repr(["bash", str(fixture / TWIN_REL), *args])],
        lambda: subprocess.run(
            ["bash", str(fixture / TWIN_REL), *args], timeout=600, check=False, **kwargs
        ),
        work=(fixture.parent,),
    )
    new = subprocess.run(["python3", "-m", PORT_MODULE, *args], timeout=600, check=False, **kwargs)
    return old, new


def assert_same(
    old: subprocess.CompletedProcess[str], new: subprocess.CompletedProcess[str]
) -> None:
    assert new.returncode == old.returncode, "exit: twin %s, port %s (%r)" % (
        old.returncode,
        new.returncode,
        old.stderr,
    )
    assert new.stdout == old.stdout
    # `go test` prints a per-package wall time, and the two runs get different ones. Everything else on the stream must match byte for byte.
    assert _mask(new.stderr) == _mask(old.stderr)


def _mask(text: str) -> str:
    # A panic's goroutine trace carries pointer values and goroutine ids, which differ run to run exactly as the wall times do.
    text = re.sub(r"[0-9]+\.[0-9]+s", "<t>", text)
    text = re.sub(r"goroutine [0-9]+", "goroutine <g>", text)
    text = re.sub(r"0x[0-9a-f]+", "<p>", text)
    # The old side is a golden recorded on one Go release and the port runs live on whichever the host has. A panic's header and frames are the Go runtime's own words: 1.26 prints `[recovered, repanicked]` once, 1.24 prints `[recovered]` and a second `panic:` line, and the frames carry GOROOT paths and stdlib line numbers. The panic text and the failing package line stay compared.
    text = re.sub(
        r"(panic: [^\n]*?) \[recovered[^\]]*\]\n(?:\tpanic: [^\n]*\n)?", r"\1 [recovered]\n", text
    )
    return re.sub(
        r"(goroutine <g> \[running\]:\n).*?(?=^FAIL\t)",
        r"\1<frames>\n",
        text,
        flags=re.DOTALL | re.MULTILINE,
    )


def _bin_without(tmp_path: pathlib.Path, drop: str) -> str:
    d = tmp_path / f"bin-no-{drop}"
    d.mkdir(exist_ok=True)
    for tool in (
        "bash",
        "sh",
        "env",
        "python3",
        "go",
        "sed",
        "cat",
        "mktemp",
        "rm",
        "mkdir",
        "chmod",
        "dirname",
        "grep",
        "head",
        "tail",
        "printf",
        "cut",
        "tr",
        "sort",
        "wc",
        "awk",
        "xargs",
    ):
        if tool == drop:
            continue
        src = shutil.which(tool)
        if src and not (d / tool).exists():
            (d / tool).symlink_to(src)
    return str(d)


def _real_tree_env() -> dict[str, str]:
    return {
        "PATH": os.environ.get("PATH", ""),
        "HOME": os.environ.get("HOME", "/tmp"),
        "LC_ALL": "C",
        "LANG": "C",
        "PYTHONPATH": str(ROOT / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        **CORES_HELD,
    }


# --------------------------------------------------------------------------- The real tree ---------------------------------------------------------------------------


def test_selftest_is_byte_identical() -> None:
    kwargs: diff.RunKwargs = {
        "env": _real_tree_env(),
        "cwd": str(ROOT),
        "capture_output": True,
        "text": True,
    }
    old = diff.twin_result(
        TWIN_REL,
        [repr(["bash", str(TWIN), "--selftest"])],
        lambda: subprocess.run(
            ["bash", str(TWIN), "--selftest"], timeout=180, check=False, **kwargs
        ),
        work=(),
    )
    new = subprocess.run(
        ["python3", "-m", PORT_MODULE, "--selftest"], timeout=180, check=False, **kwargs
    )
    assert old.returncode == 0, old.stderr
    assert "proxy-lib selftest: 4 case(s) passed" in old.stdout
    assert (new.returncode, new.stdout, new.stderr) == (old.returncode, old.stdout, old.stderr)


def test_real_tree_passes_through_the_port() -> None:
    """The only case that compiles the real renet packages. The bash twin it was compared with is retired (PLAN-retire-bash-oracles B3), so the port is asserted on its own.

    NOT SPLIT PER PACKAGE, ON A MEASUREMENT (agent/plans/PLAN-prepush-full-cpu.md PF13, 2026-10-05). The plan proposed one item per Go package on the hypothesis that this is one serial `go test` over every package. It is one `go test`, but not a serial one: `go test` builds and runs packages `-p GOMAXPROCS` wide, and this module measured 648% CPU over a 95 s serial pytest run on the 24-core host, this item 24.6 s of it with a warm build cache (the 68.4 s in the 2026-10-03 junit was taken under `-n 8` contention). The assertion is the port's own whole-run verdict ("3 check(s) passed"), which a per-package item could only reproduce through a per-package mode in `rediacc_ci.proxies.go_unit`, and each item would pay `go list` and the link step again. The module declares no xdist group, so its items already spread.
    """
    kwargs: diff.RunKwargs = {
        "env": _real_tree_env(),
        "cwd": str(ROOT),
        "capture_output": True,
        "text": True,
    }
    new = subprocess.run(["python3", "-m", PORT_MODULE], timeout=1800, check=False, **kwargs)
    if new.returncode == 77:
        pytest.skip(f"the port reports cannot-run here: {new.stderr.strip()[:200]}")
    assert new.returncode == 0, new.stderr
    assert "3 check(s) passed, 3 requirement(s) present" in new.stdout
    assert "excluded as root-only" in new.stdout


# --------------------------------------------------------------------------- Fixture cases over a synthetic module ---------------------------------------------------------------------------


def test_the_derived_subset_prints_its_whole_shape(tmp_path: pathlib.Path) -> None:
    fixture = build_fixture(tmp_path)
    old, new = run_both(fixture)
    assert old.returncode == 0, old.stderr
    assert "4 ./pkg/... package(s) have tests; 2 excluded as root-only; 2 in the subset" in (
        old.stdout
    )
    assert "  - pkg/priv\n  - pkg/tu\n" in old.stdout
    assert "one result line per package (2 of 2)" in old.stdout
    assert_same(old, new)


def test_a_testutil_only_package_is_excluded_by_both_sides(tmp_path: pathlib.Path) -> None:
    """The DELIBERATE breadth of `:100`, driven rather than argued.

    `pkg/tu` has no `Geteuid` and no `RequireRoot` -- only the string `testutil.` -- and the fourth alternative of the exclusion grep drops it anyway. Documented as intended rather than as debt since 2026-09-10: a per-symbol rule could only be a hand-typed allowlist, which goes stale in the direction that runs LUKS and loop-device tests unprivileged on a workstation. Over-exclusion
    is visible (the names are printed every run), under-exclusion is a hazard. On the real tree it removes NOTHING extra, which `test_the_fourth_alternative_removes_nothing_extra_on_the_real_tree` measures rather than asserts in prose.
    """
    with_tu = build_fixture(tmp_path / "with", files={**PLAIN, **TU})
    old_w, new_w = run_both(with_tu)
    assert "3 ./pkg/... package(s) have tests; 1 excluded as root-only; 2 in the subset" in (
        old_w.stdout
    )
    assert "  - pkg/tu\n" in old_w.stdout
    assert_same(old_w, new_w)

    # Remove only the `testutil.` mention: the very same package comes back.
    clean = dict(TU)
    clean[f"{RENET}/pkg/tu/tu_test.go"] = clean[f"{RENET}/pkg/tu/tu_test.go"].replace(
        "testutil.", "helper_"
    )
    without = build_fixture(tmp_path / "without", files={**PLAIN, **clean})
    old_o, new_o = run_both(without)
    assert "3 ./pkg/... package(s) have tests; 0 excluded as root-only; 3 in the subset" in (
        old_o.stdout
    )
    assert_same(old_o, new_o)


def test_no_test_files_at_all_is_an_empty_subset_refusal(tmp_path: pathlib.Path) -> None:
    files = {k: v for k, v in PLAIN.items() if not k.endswith("_test.go")}
    fixture = build_fixture(tmp_path, files=files)
    old, new = run_both(fixture)
    assert old.returncode == 1
    assert "the derived subset is EMPTY" in old.stderr
    assert "exits 0 and proves nothing" in old.stderr
    assert_same(old, new)


def test_an_exclusion_that_swallows_everything_is_also_refused(tmp_path: pathlib.Path) -> None:
    fixture = build_fixture(tmp_path, files={**PRIV, **TU})
    old, new = run_both(fixture)
    assert old.returncode == 1
    assert "2 ./pkg/... package(s) have tests; 2 excluded as root-only; 0 in the subset" in (
        old.stdout
    )
    assert "the derived subset is EMPTY" in old.stderr
    assert_same(old, new)


def test_a_planted_failing_test_is_reported_by_both_sides(tmp_path: pathlib.Path) -> None:
    files = dict(PLAIN)
    files[f"{RENET}/pkg/beta/beta_test.go"] = (
        'package beta\n\nimport "testing"\n\nfunc TestB(t *testing.T) '
        '{ t.Fatal("planted failure") }\n'
    )
    fixture = build_fixture(tmp_path, files=files)
    old, new = run_both(fixture)
    assert old.returncode == 1
    assert "go test exited 1" in old.stderr
    assert "--- FAIL: TestB" in old.stderr
    # The failing test's OWN line, not only its header (CI run 36701282219 showed the header alone).
    assert re.search(r"^    beta_test\.go:\d+: planted failure$", old.stderr, re.MULTILINE), (
        old.stderr
    )
    # One failing package among two is still two result lines: the bare `FAIL` lines are not results.
    assert "one result line per package (2 of 2); 1 ok, 0 with no test files" in old.stdout
    assert "packages went missing" not in old.stderr
    assert_same(old, new)


# A failing test whose message spans many lines, a subtest failure, and a
# panicking package: the three shapes the evidence filter must keep.
NOISY = {
    f"{RENET}/pkg/beta/beta_test.go": (
        'package beta\n\nimport (\n\t"fmt"\n\t"strings"\n\t"testing"\n)\n\n'
        "func TestLong(t *testing.T) {\n"
        '\tvar b strings.Builder\n\tfor i := 1; i <= 100; i++ { fmt.Fprintf(&b, "row %03d\\n", i) }\n'
        '\tt.Errorf("script output:\\n%s", b.String())\n}\n\n'
        "func TestSub(t *testing.T) {\n"
        '\tt.Log("outer log line")\n'
        '\tt.Run("inner", func(t *testing.T) { t.Fatal("inner assertion text") })\n}\n'
    ),
    f"{RENET}/pkg/gamma/gamma_test.go": (
        'package gamma\n\nimport "testing"\n\n'
        'func TestPanics(t *testing.T) { panic("gamma exploded") }\n'
    ),
}


def test_the_failing_tests_own_output_is_kept_and_bounded(tmp_path: pathlib.Path) -> None:
    fixture = build_fixture(tmp_path, files={**PLAIN, **NOISY})
    old, new = run_both(fixture)
    assert old.returncode == 1
    err = old.stderr
    assert "--- FAIL: TestLong" in err
    assert "        row 001" in err
    # 60 lines kept after the header: the message line and rows 001-059.
    assert "        row 059" in err
    assert "row 060" not in err
    assert "    ... (cut at 60 line(s) for this test)" in err
    assert "outer log line" in err
    assert "    --- FAIL: TestSub/inner" in err
    assert "inner assertion text" in err
    assert "panic: gamma exploded" in err
    # Three packages, two failing: three result lines, however many bare FAIL lines go test adds.
    assert "one result line per package (3 of 3); 1 ok, 0 with no test files" in old.stdout
    assert_same(old, new)


def test_a_package_with_no_result_line_is_named(tmp_path: pathlib.Path) -> None:
    """The branch the count exists for, driven: `go test` reports one of the two subset packages and exits 0."""
    real_go = shutil.which("go")
    assert real_go
    shim = tmp_path / "shim"
    shim.mkdir()
    (shim / "go").write_text(
        "#!/bin/bash\n"
        "if [ \"$1\" = test ]; then printf 'ok  \\tscratch/renet/pkg/alpha\\t0.001s\\n'; exit 0; fi\n"
        f'exec {real_go} "$@"\n',
        encoding="utf-8",
    )
    (shim / "go").chmod(0o755)
    fixture = build_fixture(tmp_path, files=PLAIN)
    old, new = run_both(fixture, path=f"{shim}:{os.environ.get('PATH', '/usr/bin:/bin')}")
    assert old.returncode == 1
    assert "go test reported 1 result line(s) for 2 package(s)" in old.stderr
    assert "  - no result line: scratch/renet/pkg/beta\n" in old.stderr
    assert "no result line: scratch/renet/pkg/alpha" not in old.stderr
    assert_same(old, new)


def test_a_missing_go_is_77_not_a_verdict(tmp_path: pathlib.Path) -> None:
    fixture = build_fixture(tmp_path)
    old, new = run_both(fixture, path=_bin_without(tmp_path, "go"))
    assert old.returncode == 77
    assert "go is not on PATH" in old.stderr
    assert_same(old, new)


def test_a_go_list_that_produces_nothing_is_77_not_a_finding(tmp_path: pathlib.Path) -> None:
    """A cold module cache with no network is cannot-run, never a verdict."""
    fixture = build_fixture(tmp_path, go_mod="this is not a go.mod\n")
    old, new = run_both(fixture)
    assert old.returncode == 77
    assert "'go list ./pkg/...' produced nothing" in old.stderr
    assert "The renet unit tests were NOT exercised" in old.stderr
    assert_same(old, new)


# --------------------------------------------------------------------------- The planted defect: this differential must be able to go RED ---------------------------------------------------------------------------


def test_a_planted_defect_in_the_port_is_caught(tmp_path: pathlib.Path) -> None:
    """The plant narrows the exclusion regex to the two privileged markers.

    That is the change a well-meaning reader would make after seeing the over-exclusion documented above, and it is exactly what must NOT happen in a port: `pkg/tu` re-enters the subset on the new side only.
    """
    source = (ROOT / PORT_REL).read_text(encoding="utf-8")
    planted = source.replace(
        'r"%s"' % go_unit.EXCLUDE_RE.pattern,
        'r"Geteuid|RequireRoot|requireRoot|Getuid"',
        1,
    )
    assert planted != source, "EXCLUDE_RE moved; re-aim the plant"

    good = build_fixture(tmp_path / "good")
    old_g, new_g = run_both(good)
    assert_same(old_g, new_g)

    bad = build_fixture(tmp_path / "bad", port_source=planted)
    old_b, new_b = run_both(bad)
    assert old_b.stdout != new_b.stdout, "THE PLANT DID NOT FIRE"
    assert "2 excluded as root-only; 2 in the subset" in old_b.stdout
    assert "1 excluded as root-only; 3 in the subset" in new_b.stdout


def test_a_getuid_only_package_is_now_excluded(tmp_path: pathlib.Path) -> None:
    """The real gap found 2026-09-10: `os.Getuid()` matched none of the first four alternatives, so a package gated only by it (like the real
    `pkg/storage`) stayed in the subset and hard-failed under `CI=true`.
    """
    fixture = build_fixture(tmp_path, files={**PLAIN, **GU})
    old, new = run_both(fixture)
    assert old.returncode == 0, old.stderr
    assert "3 ./pkg/... package(s) have tests; 1 excluded as root-only; 2 in the subset" in (
        old.stdout
    )
    assert_same(old, new)


# --------------------------------------------------------------------------- The pure helpers ---------------------------------------------------------------------------


def test_candidates_keeps_only_packages_with_test_files() -> None:
    listing = "a 0 0 /x/a\nb 1 0 /x/b\nc 0 2 /x/c\nd 3 4 /x/d"
    assert go_unit.candidates(listing) == ["b 1 0 /x/b", "c 0 2 /x/c", "d 3 4 /x/d"]
    assert go_unit.candidates("") == []


def test_candidates_skips_a_line_awk_could_not_read() -> None:
    assert go_unit.candidates("only two") == []
    assert go_unit.candidates("a x y /x/a") == []


def test_subset_of_strips_the_cwd_prefix_and_honours_the_exclusion() -> None:
    cands = ["m/pkg/a 1 0 /w/pkg/a", "m/pkg/b 1 0 /w/pkg/b"]
    assert go_unit.subset_of(cands, "/w", ["pkg/b"]) == ["m/pkg/a"]
    # An empty exclusion list keeps everything, matching `[[ -n "$EXCLUDED_DIRS" ]]`.
    assert go_unit.subset_of(cands, "/w", []) == ["m/pkg/a", "m/pkg/b"]
    # A directory outside the cwd keeps its absolute path and matches nothing.
    assert go_unit.subset_of(["m/x 1 0 /other/x"], "/w", ["x"]) == ["m/x"]


def test_excluded_dirs_reads_a_symlinked_checkout_through_its_resolved_paths(
    tmp_path: pathlib.Path,
) -> None:
    real = tmp_path / "real"
    (real / "pkg" / "a").mkdir(parents=True)
    test_file = real / "pkg" / "a" / "a_test.go"
    test_file.write_text("package a\nvar _ = os.Geteuid()\n", encoding="utf-8")
    link = tmp_path / "link"
    link.symlink_to(real)
    built = go_unit.built_test_files("%s\ta_test.go" % test_file.parent)
    assert go_unit.excluded_dirs(link, built) == ["pkg/a"]
    # No listing means every test file is scanned, the twin's shape; an EMPTY listing would skip them all.
    assert go_unit.excluded_dirs(link, None) == ["pkg/a"]
    assert go_unit.excluded_dirs(link, set()) == []


def test_test_func_count_tolerates_spacing_and_parameter_names() -> None:
    text = "func TestA(t *testing.T) {}\nfunc  TestB( tt  *testing.T ) {}\nfunc helper(t *testing.T) {}\nfunc TestC(*testing.T) {}\nfunc TestD(\n\t_ *testing.T,\n) {}\n"
    assert len(go_unit.TEST_FUNC_RE.findall(text)) == 3


def test_a_symlinked_renet_keeps_root_only_packages_out_of_the_subset(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """`go list` reports resolved directories; the cwd prefix handed to `subset_of` must be resolved too."""
    real = tmp_path / "real"
    renet = real / "private" / "renet"
    for name, body in (("a", "package a\n"), ("b", "package b\nvar _ = os.Geteuid()\n")):
        (renet / "pkg" / name).mkdir(parents=True)
        (renet / "pkg" / name / (name + "_test.go")).write_text(body, encoding="utf-8")
    (renet / "go.mod").write_text("module m\n", encoding="utf-8")
    link = tmp_path / "link"
    link.symlink_to(real)
    monkeypatch.setattr(go_unit, "_proxy_root", lambda: link)
    tested: list[list[str]] = []

    def fake_run(argv: list[str], **_kw: object) -> subprocess.CompletedProcess[str]:
        if argv[:2] == ["go", "list"]:
            fmt = argv[3]
            lines = []
            for name in ("a", "b"):
                directory = renet / "pkg" / name
                if fmt == go_unit.GO_LIST_FORMAT:
                    lines.append("m/pkg/%s 1 0 %s" % (name, directory))
                else:
                    lines.append("%s\t%s_test.go" % (directory, name))
            return subprocess.CompletedProcess(argv, 0, "\n".join(lines) + "\n", "")
        tested.append(argv)
        return subprocess.CompletedProcess(argv, 0, "ok  \tm/pkg/a\t0.1s\n", "")

    monkeypatch.setattr(go_unit.subprocess, "run", fake_run)
    assert go_unit.run() == 0
    assert "2 ./pkg/... package(s) have tests; 1 excluded as root-only; 1 in the subset" in (
        capsys.readouterr().out
    )
    assert tested[0][-1] == "m/pkg/a"
    assert "m/pkg/b" not in tested[0]


# `go test -count=1 ./a ./b ./c` with ./a failing, ./c test-less, as go 1.26 prints it: the bare `FAIL` after a failing package's output and the bare `FAIL` closing a failing run are NOT result lines.
GO_TEST_STDOUT = (
    "--- FAIL: TestA (0.00s)\n"
    "    a_test.go:3: boom\n"
    "        second line\n"
    "        \n"
    "        after blank\n"
    "    --- FAIL: TestA/sub (0.00s)\n"
    "        a_test.go:3: subfail\n"
    "FAIL\n"
    "FAIL\tx/a\t0.004s\n"
    "ok  \tx/b\t0.003s\n"
    "?   \tx/c\t[no test files]\n"
    "FAIL\n"
)


def test_the_result_count_ignores_the_bare_fail_lines() -> None:
    """The false "67 result lines for 65 packages" of CI run 36701282219, with its control."""
    assert go_unit._count_lines(GO_TEST_STDOUT, go_unit.REPORTED_RE) == 3
    assert go_unit.reported_packages(GO_TEST_STDOUT) == ["x/a", "x/b", "x/c"]
    assert go_unit._count_lines(GO_TEST_STDOUT, go_unit.OK_RE) == 1
    # CONTROL: the pre-fix patterns over the same bytes produce exactly the reported miscount (+2 for one failing package) and count the two `--- FAIL` headers' top-level one as ok.
    assert go_unit._count_lines(GO_TEST_STDOUT, re.compile(r"^(ok|FAIL|\?)")) == 5
    assert go_unit._count_lines(GO_TEST_STDOUT, re.compile(r"^(ok|---)")) == 2


def test_failure_evidence_keeps_the_assertion_text() -> None:
    kept = go_unit.failure_evidence(GO_TEST_STDOUT)
    assert kept == [
        "--- FAIL: TestA (0.00s)",
        "    a_test.go:3: boom",
        "        second line",
        "        ",
        "        after blank",
        "    --- FAIL: TestA/sub (0.00s)",
        "        a_test.go:3: subfail",
        "FAIL",
        "FAIL\tx/a\t0.004s",
        "FAIL",
    ]
    # CONTROL: the pre-fix grep kept the headers and none of the assertion text.
    old = [ln for ln in GO_TEST_STDOUT.split("\n") if re.search(r"^(FAIL|---|\s+---)", ln)]
    assert not any("boom" in ln or "subfail" in ln for ln in old)


def test_failure_evidence_cuts_a_block_and_says_so() -> None:
    body = "".join(f"    row {i}\n" for i in range(1, 11))
    kept = go_unit.failure_evidence("--- FAIL: TestX (0.00s)\n" + body + "FAIL\n", max_lines=3)
    assert kept == [
        "--- FAIL: TestX (0.00s)",
        "    row 1",
        "    row 2",
        "    row 3",
        "    ... (cut at 3 line(s) for this test)",
        "FAIL",
    ]


def test_the_documented_predicate_matches_the_grep_character_for_character() -> None:
    """The anti-drift guard for the fix of 2026-09-10.

    The twin's header described a NARROWER predicate than its own grep for as long as anyone had read it, and a comment cannot go red on its own. The twin is retired (PLAN-retire-bash-oracles B3), so two places remain and must hold one string: the port's docstring quotes the predicate verbatim, and `EXCLUDE_RE` equals it.
    """
    pattern = go_unit.EXCLUDE_RE.pattern
    assert (
        pattern
        == r"Geteuid|RequireRoot|requireRoot|testutil\.(?!AsOrdinaryUser\b)|(?<!dockergrant\.UID\(os\.)Getuid"
    )
    assert "`%s`" % pattern in (go_unit.__doc__ or ""), (
        f"the port's docstring does not quote its own predicate {pattern!r} verbatim; "
        "a paraphrase is exactly how the documentation drifted from the grep"
    )


def test_the_fourth_alternative_removes_nothing_extra_on_the_real_tree() -> None:
    r"""The measurement behind "blast radius: ZERO packages", re-run every time.

    `testutil\.` is the broad alternative. Today every directory it matches is already matched by `Geteuid|RequireRoot|requireRoot`, so the breadth costs no local coverage at all. If that stops being true, the cost stops being hypothetical and the trade-off in the twin's header needs re-arguing, so this reds rather than the sentence quietly going stale.
    """
    renet = ROOT / "private" / "renet"
    if not (renet / "pkg").is_dir():
        pytest.skip("private/renet is not checked out")
    narrow = re.compile(r"Geteuid|RequireRoot|requireRoot")
    broad = re.compile(r"testutil\.(?!AsOrdinaryUser\b)")
    fifth = re.compile(r"(?<!dockergrant\.UID\(os\.)Getuid")
    narrow_dirs: set[str] = set()
    broad_dirs: set[str] = set()
    fifth_dirs: set[str] = set()
    seen = 0
    for path in (renet / "pkg").rglob("*_test.go"):
        text = path.read_text(encoding="utf-8", errors="replace")
        seen += 1
        rel = str(path.parent.relative_to(renet))
        if narrow.search(text):
            narrow_dirs.add(rel)
        if broad.search(text):
            broad_dirs.add(rel)
        if fifth.search(text):
            fifth_dirs.add(rel)
    assert seen > 0, "no _test.go files were scanned, so this measurement is vacuous"
    assert broad_dirs, "the broad alternative matched NOTHING, so the claim is vacuous"
    assert broad_dirs <= narrow_dirs, (
        "the fourth alternative now excludes packages the first three do not: "
        f"{sorted(broad_dirs - narrow_dirs)}. That is real lost local coverage; "
        "re-argue the trade-off in the twin's header rather than deleting this test."
    )
    # Unlike the fourth, the fifth is NOT a strict subset -- it is why it was added. `pkg/storage`, `pkg/repository` and `pkg/filesystem` sit outside the first four alternatives entirely and are real, measured gains.
    assert fifth_dirs - narrow_dirs - broad_dirs, (
        "the fifth alternative now adds NOTHING beyond the first four; if that "
        "is genuinely true the alternative is dead weight and this test should "
        "say so, not silently pass"
    )
    # The union is what the proxy actually excludes.
    assert set(go_unit.excluded_dirs(renet)) == narrow_dirs | broad_dirs | fifth_dirs


def test_the_helper_for_an_ordinary_user_excludes_no_package(tmp_path: pathlib.Path) -> None:
    """`testutil.AsOrdinaryUser` and the owner of a grant store keep a package in the subset; any other helper beside them, a longer name, or a look at the user does not."""
    bodies = {
        "only": "testutil.AsOrdinaryUser(t)",
        "owner": "dockergrant.Store{TrustedUID: dockergrant.UID(os.Getuid())}",
        "beside": "testutil.AsOrdinaryUser(t); testutil.RequireBtrfs(t)",
        "longer": "testutil.AsOrdinaryUserWithMounts(t)",
        "gated": "if os.Getuid() != 0 { t.Skip() }",
    }
    for name, body in bodies.items():
        target = tmp_path / "pkg" / name / "a_test.go"
        target.parent.mkdir(parents=True)
        target.write_text(f"package {name}\n// {body}\n", encoding="utf-8")
    assert go_unit.excluded_dirs(tmp_path) == ["pkg/beside", "pkg/gated", "pkg/longer"]


def test_the_real_trees_excluded_dirs_carry_no_regex_metacharacters() -> None:
    """`:83` is `grep -qx "$rel"`, not `-qxF`, so a metacharacter would diverge.

    This is the measurement that licenses `_is_excluded` using plain equality. Skipped when the submodule is absent rather than asserted vacuously.
    """
    renet = ROOT / "private" / "renet"
    if not (renet / "pkg").is_dir():
        pytest.skip("private/renet is not checked out")
    dirs = go_unit.excluded_dirs(renet)
    assert dirs, "the exclusion found NOTHING, so this check would be vacuous"
    bad = [d for d in dirs if any(ch in d for ch in ".*[]^$\\+?(){}|")]
    assert bad == [], f"a BRE metacharacter in an excluded path: {bad}"


# --------------------------------------------------------------------------- Build-tagged markers (PLAN-backup-program J1) ---------------------------------------------------------------------------

# A package whose ONLY marker sits in a test file behind a build tag the default build does not set: `go test` here never compiles that file, so the package is safe to run and belongs in the subset. `pkg/chunkstore` and `pkg/delta` are this shape on the real tree (`//go:build btrfs`).
TAGGED = {
    f"{RENET}/pkg/tagged/tagged.go": "package tagged\n\nfunc G() int { return 6 }\n",
    f"{RENET}/pkg/tagged/tagged_test.go": (
        'package tagged\n\nimport "testing"\n\nfunc TestG(t *testing.T) '
        '{ if G() != 6 { t.Fatal("no") } }\n'
    ),
    f"{RENET}/pkg/tagged/root_test.go": (
        '//go:build btrfs\n\npackage tagged\n\nimport (\n\t"os"\n\t"testing"\n)\n\n'
        'func TestRoot(t *testing.T) {\n\tif os.Geteuid() != 0 {\n\t\tt.Fatal("root only")\n\t}\n}\n'
    ),
}


def test_a_marker_behind_an_unset_build_tag_does_not_exclude_the_package(
    tmp_path: pathlib.Path,
) -> None:
    fixture = build_fixture(tmp_path, files={**PLAIN, **PRIV, **TAGGED})
    new = subprocess.run(
        ["python3", "-m", PORT_MODULE],
        timeout=600,
        check=False,
        env=_env(fixture),
        cwd=str(fixture),
        capture_output=True,
        text=True,
    )
    assert new.returncode == 0, new.stderr
    assert "4 ./pkg/... package(s) have tests; 1 excluded as root-only; 3 in the subset" in (
        new.stdout
    )
    assert "  - pkg/priv\n" in new.stdout
    assert "  - pkg/tagged" not in new.stdout

    # THE CONTROL: drop the build tag and the same marker excludes the package again.
    untagged = dict(TAGGED)
    untagged[f"{RENET}/pkg/tagged/root_test.go"] = untagged[
        f"{RENET}/pkg/tagged/root_test.go"
    ].replace("//go:build btrfs\n\n", "")
    control = build_fixture(tmp_path / "control", files={**PLAIN, **PRIV, **untagged})
    ctl = subprocess.run(
        ["python3", "-m", PORT_MODULE],
        timeout=600,
        check=False,
        env=_env(control),
        cwd=str(control),
        capture_output=True,
        text=True,
    )
    assert "2 excluded as root-only; 2 in the subset" in ctl.stdout, ctl.stdout
    assert "  - pkg/tagged\n" in ctl.stdout


def test_built_test_files_reads_the_tab_separated_listing() -> None:
    listing = "/w/pkg/a\ta_test.go\tx_test.go\n/w/pkg/b\n/w/pkg/c d\tc_test.go\n"
    assert go_unit.built_test_files(listing) == {
        "/w/pkg/a/a_test.go",
        "/w/pkg/a/x_test.go",
        "/w/pkg/c d/c_test.go",
    }
    assert go_unit.built_test_files("") == set()


def test_excluded_dirs_with_built_scans_only_the_built_files(tmp_path: pathlib.Path) -> None:
    renet = tmp_path / "renet"
    (renet / "pkg" / "t").mkdir(parents=True)
    (renet / "pkg" / "t" / "plain_test.go").write_text("package t\n", encoding="utf-8")
    tagged = renet / "pkg" / "t" / "root_test.go"
    tagged.write_text("//go:build btrfs\n\npackage t\n// os.Geteuid()\n", encoding="utf-8")
    assert go_unit.excluded_dirs(renet) == ["pkg/t"]
    built = {str(renet / "pkg" / "t" / "plain_test.go")}
    assert go_unit.excluded_dirs(renet, built) == []
    assert go_unit.excluded_dirs(renet, built | {str(tagged)}) == ["pkg/t"]


def test_watched_report_counts_tests_and_names_the_state(tmp_path: pathlib.Path) -> None:
    renet = tmp_path / "renet"
    pkg = renet / "pkg" / "chunkstore"
    pkg.mkdir(parents=True)
    f = pkg / "a_test.go"
    f.write_text(
        "package chunkstore\n\nfunc TestOne(t *testing.T) {}\nfunc TestTwo(t *testing.T) {}\n"
        "func helper(t *testing.T) {}\n",
        encoding="utf-8",
    )
    lines = go_unit.watched_report(renet, {str(f)}, [])
    assert lines == [
        "proxy go-unit: pkg/chunkstore: in the subset, 2 Test function(s) in its default-build test files"
    ]
    lines = go_unit.watched_report(renet, {str(f)}, ["pkg/chunkstore"])
    assert "EXCLUDED (root-only)" in lines[0]


def test_the_real_tree_runs_the_chunk_store_tests() -> None:
    """J1's acceptance on the real tree: pkg/chunkstore is in the subset with a non-zero Test count."""
    renet = ROOT / "private" / "renet"
    if not (renet / "pkg" / "chunkstore").is_dir():
        pytest.skip("private/renet is not checked out")
    listing = subprocess.run(
        ["go", "list", "-f", go_unit.GO_LIST_TEST_FILES_FORMAT, "./pkg/..."],
        cwd=str(renet),
        capture_output=True,
        text=True,
        check=False,
        timeout=600,
    ).stdout
    built = go_unit.built_test_files(listing)
    assert built, "go list reported no test files, so this check would be vacuous"
    excluded = go_unit.excluded_dirs(renet, built)
    assert "pkg/chunkstore" not in excluded
    report = [
        line for line in go_unit.watched_report(renet, built, excluded) if "pkg/chunkstore" in line
    ]
    assert report
    assert "in the subset" in report[0]
    assert int(report[0].split(", ")[1].split()[0]) > 0


def test_a_hung_warmup_changes_nothing(tmp_path, monkeypatch):
    """Review 3a601865.1: `_prewarm_gocache` swallows a warm-up timeout, so the session fixture does not error every case."""

    def hang(*_args, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="go", timeout=600)

    monkeypatch.setattr(shutil, "which", lambda _name: "/usr/bin/go")
    monkeypatch.setattr(subprocess, "run", hang)
    monkeypatch.setitem(_GOCACHE, "dir", str(tmp_path / "cache"))
    _prewarm_gocache(tmp_path)


def test_an_unlaunchable_warmup_changes_nothing_and_says_so(tmp_path, monkeypatch, capsys):
    """Review 0c6f1a63.2: the OSError arm of the warm-up's except tuple, and the note the abandoned warm-up prints."""

    def missing(*_args, **_kwargs):
        raise FileNotFoundError("go")

    monkeypatch.setattr(shutil, "which", lambda _name: "/usr/bin/go")
    monkeypatch.setattr(subprocess, "run", missing)
    monkeypatch.setitem(_GOCACHE, "dir", str(tmp_path / "cache"))
    _prewarm_gocache(tmp_path)
    assert "go cache warm-up abandoned: FileNotFoundError" in capsys.readouterr().err

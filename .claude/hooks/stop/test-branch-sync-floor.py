#!/usr/bin/env python3
"""Controls for the branch-sync FLOOR states the Stop hook reads through `wl_prscope.branch_sync_floor` (operator rulings ASKED 2026-12-05).

    python3 .claude/hooks/stop/test-branch-sync-floor.py

Each case builds its own real repositories: a bare origin, its clone as the main checkout on the development branch, and a linked landing tree on the landing branch bound by the landing record, the development branch cut at the landing tip. S-PENDING (a landing commit waits), S-CONFLICT (it cannot apply, and its `Writer-Agent:` writer is named), S-NEEDED (a red landing gate a development commit fixed, read from ci:quick receipts) each have a quiet control: the same world with nothing waiting, with no landing record, and with the gate green on the landing PR. A reader that cannot load answers quiet and says why.
"""

import importlib.util
import json
import pathlib
import subprocess
import sys

_REAL = pathlib.Path(__file__).resolve()
_CI = _REAL.parents[3] / ".ci" / "rediacc_ci"
_SYSPATH = importlib.util.spec_from_file_location(
    "syspath", _REAL.parents[2] / "rediacc_hooks" / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(_REAL.parent)


def _by_file(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise SystemExit("%s: %s is missing" % (__file__, path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


controls = _by_file("controls", _CI / "controls.py")
runtmp = _by_file("runtmp", _CI / "runtmp.py")
policy = _by_file("commit_policy_floor", _REAL.parents[2] / "rediacc_hooks" / "commit_policy.py")
T = controls.Controls("branch-sync-floor", floor=16)
check = T.check

LANDING = "1205-1"
DEV = "1205-2"
GATE = "check:fixture"
GIT_FLAGS = (
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.invalid",
    "-c",
    "init.defaultBranch=main",
)


def git(cwd, *args):
    done = subprocess.run(
        ["git", *GIT_FLAGS, *map(str, args)], cwd=cwd, capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        raise SystemExit("fixture: git %s: %s" % (" ".join(map(str, args)), done.stderr))
    return done.stdout.strip()


def commit(tree, files, subject, body=""):
    for name, text in files.items():
        path = tree / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        git(tree, "add", "--", name)
    git(tree, "commit", "-q", "-m", subject + ("\n\n" + body if body else ""))
    return git(tree, "rev-parse", "HEAD")


def world(base, name):
    root = base / name
    root.mkdir()
    origin, main, landing = root / "origin.git", root / "main", root / "landing"
    git(root, "init", "-q", "--bare", "-b", "main", origin)
    git(root, "clone", "-q", origin, main)
    git(main, "checkout", "-q", "-B", "main")
    commit(
        main,
        {"code.txt": "one\ntwo\nthree\n", "src/a.txt": "broken\n", ".gitignore": ".ci/cache/\n"},
        "chore: seed",
    )
    git(main, "push", "-q", "origin", "main")
    git(main, "worktree", "add", "-q", "-b", LANDING, landing, "main")
    git(main, "checkout", "-q", "-b", DEV, LANDING)
    policy.write_landing_record(str(main), str(landing), LANDING)
    return main, landing


def receipt(tree, head, verdict, finished):
    folder = tree / ".ci" / "cache" / "receipts"
    folder.mkdir(parents=True, exist_ok=True)
    doc = {
        "head": head,
        "finishedAt": finished,
        "failed": [] if verdict == "ok" else [GATE],
        "gates": {GATE: {"verdict": verdict, "inputs": {"globs": ["src/**"], "files": []}}},
    }
    (folder / ("%s.json" % finished)).write_text(json.dumps(doc), encoding="utf-8")


def main():
    import wl_prscope

    base = pathlib.Path(runtmp.run_dir("branch-sync-floor-"))
    check(
        "the floor's states are branch_sync's",
        wl_prscope.SYNC_STATES,
        ("S-CONFLICT", "S-PENDING", "S-NEEDED"),
    )

    # Quiet: nothing waits.
    main_tree, landing = world(base, "quiet")
    check("nothing waits: quiet", wl_prscope.branch_sync_floor(main_tree), ("", ""))

    # S-PENDING, and its control without the record.
    sha = commit(landing, {"code.txt": "one\ntwo\nthree\nfour\n"}, "fix: landing repair")
    state, line = wl_prscope.branch_sync_floor(main_tree)
    check("a landing commit waits: S-PENDING", state, "S-PENDING")
    check("S-PENDING names the verb", "./run.sh worktree sync --to dev" in line, True)
    check("S-PENDING names the commit", sha[:12] in line, True)
    record = (
        pathlib.Path(git(main_tree, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        / "rediacc-landing.json"
    )
    record.unlink()
    notes: list[str] = []
    check(
        "no landing record: quiet",
        wl_prscope.branch_sync_floor(main_tree, note=notes.append),
        ("", ""),
    )
    check("no landing record: said", any("no landing record" in n for n in notes), True)
    policy.write_landing_record(str(main_tree), str(landing), LANDING)

    # S-CONFLICT names the writer.
    main_tree, landing = world(base, "conflict")
    bad = commit(
        landing,
        {"code.txt": "one\nLANDING\nthree\n"},
        "fix: landing edit",
        "Writer-Agent: agent-f00d",
    )
    commit(main_tree, {"code.txt": "one\nDEV\nthree\n"}, "feat: dev edit")
    state, line = wl_prscope.branch_sync_floor(main_tree)
    check("a landing commit that cannot apply: S-CONFLICT", state, "S-CONFLICT")
    check("S-CONFLICT names the writer", "agent-f00d" in line, True)
    check("S-CONFLICT names the conflicted path", "code.txt" in line, True)
    check("S-CONFLICT asks for the Synced-From trailer", "Synced-From: %s" % bad in line, True)

    # S-NEEDED for a red landing gate a development commit fixed; quiet while the gate is not red.
    main_tree, landing = world(base, "needed")
    receipt(main_tree, git(main_tree, "rev-parse", "HEAD"), "fail", "2026-12-05T01")
    fix = commit(main_tree, {"src/a.txt": "fixed\n"}, "fix(src): repair the gate")
    receipt(main_tree, git(main_tree, "rev-parse", "HEAD"), "ok", "2026-12-05T02")
    check(
        "the gate is not red on the landing PR: quiet",
        wl_prscope.branch_sync_floor(main_tree),
        ("", ""),
    )
    state, line = wl_prscope.branch_sync_floor(main_tree, red_gates={GATE})
    check("a red landing gate a dev commit fixed: S-NEEDED", state, "S-NEEDED")
    check("S-NEEDED names the copy", "sync --to landing %s" % fix[:12] in line, True)
    receipt(landing, git(landing, "rev-parse", "HEAD"), "fail", "2026-12-05T03")
    check(
        "the landing receipt's red is read without a caller",
        wl_prscope.branch_sync_floor(main_tree)[0],
        "S-NEEDED",
    )

    # A reader that cannot load is quiet and says so.
    def broken():
        raise ImportError("no branch_sync here")

    notes.clear()
    check(
        "an unloadable reader: quiet",
        wl_prscope.branch_sync_floor(main_tree, note=notes.append, loader=broken),
        ("", ""),
    )
    check("an unloadable reader: said", any("no branch_sync here" in n for n in notes), True)
    T.exit()


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Control harness for block_unlinked_commit_author: the identity a commit is judged by is the one git resolves for that commit, read through the commit's own global options.

    python3 .claude/rediacc_hooks/guards/test-block_unlinked_commit_author.py    rc 0, one line per row

WHAT IT BUILDS. A fixture checkout (the guard's CLAUDE_PROJECT_DIR) whose global configuration carries a linked address, a nested repository `side` whose local configuration carries an unlinked one, a link from outside the checkout into `side`, and an identity file naming the linked address alone. Each row drives the live guard through the real dispatcher process, so check:ci-guard-mutations' redirect reaches the planted copy.

WHY THESE ROWS (class sweep of the release-guard `-C` fix, 2026-12-02). Measured through the dispatcher before `_replays`, each rc 0: `-c USER.EMAIL=<x>` (git folds a key's case), `-c author.email=<x>`, `-c committer.email=<x>`, `--config-env=user.email=<VAR>`, a `--git-dir`/`--work-tree` commit into `side` (its identity was read from the checkout's configuration), and `git -C <link>/..` into `side` (the scope read the link's own directory as a scratch place). The release guard's three shapes (a `-C` chain, `--git-dir=<dir>`, `--work-tree <dir>`) are among them, with the controls that keep a linked identity admitted.

THE DEFECT. Dropping the `--author` arm (`DEFECT`) admits the `--author` row.
"""

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
DISPATCH = str(HERE.parent / "dispatch.py")
STEM = "block_unlinked_commit_author"
LINKED = "fixture@example.invalid"
UNLINKED = "stranger@example.invalid"
MARK = "is not linked to a GitHub account"
DOUBT = "cannot be read before the command runs"
# The origin line `git config --show-origin` gives for `side`'s own address, which only a read in `side` prints.
ORIGIN = "file:.git/config\t%s" % "stranger@example.invalid"
# The `cwd` of a row carrying a fifth element, relative to the project.
SUB = "side/sub"
# Both sides of an identity pinned on the command line, so the repository a commit lands in cannot change it.
PIN = "-c author.email=%s -c committer.email=%s" % (LINKED, LINKED)


def _env(base, project=None):
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("GIT_") and k not in ("COMMIT_POLICY_OK", "EMAIL")
    }
    env.update(
        {
            "GIT_CONFIG_GLOBAL": str(base / "global.gitconfig"),
            "GIT_CONFIG_SYSTEM": "/dev/null",
            "COMMIT_IDENTITY_FILE": str(base / "commit-identity.json"),
        }
    )
    env.pop("CLAUDE_PROJECT_DIR", None)
    if project is not None:
        env["CLAUDE_PROJECT_DIR"] = str(project)
    # Re-applied after the scrub above: check:ci-guard-mutations hands the planted copy through these.
    env.update(
        {
            key: value
            for key, value in os.environ.items()
            if key in ("GUARD_MUTANT_TARGET", "GUARD_MUTANT_SOURCE", "GUARD_MUTANT_LOG")
        }
    )
    return env


def git(base, repo, *args):
    proc = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        env=_env(base),
        check=False,
    )
    if proc.returncode != 0:
        raise SystemExit("fixture git %s: rc=%d %s" % (args, proc.returncode, proc.stderr))
    return proc.stdout.strip()


def build(base):
    (base / "global.gitconfig").write_text(
        "[user]\n\tname = Fixture\n\temail = %s\n" % LINKED, encoding="utf-8"
    )
    identity = {"identities": [{"id": 1, "login": "fixture", "emails": [LINKED]}]}
    (base / "commit-identity.json").write_text(json.dumps(identity), encoding="utf-8")
    project = base / "console"
    project.mkdir()
    git(base, project, "init", "-q")
    side = project / "side"
    (side / "sub").mkdir(parents=True)
    git(base, side, "init", "-q")
    git(base, side, "config", "user.email", UNLINKED)
    outside = base / "outside"
    outside.mkdir()
    os.symlink(str(side / "sub"), str(outside / "link"))
    return project, outside


def guard(base, cmd, project, cwd):
    proc = subprocess.run(
        [sys.executable, DISPATCH, STEM],
        input=json.dumps({"tool_name": "Bash", "cwd": str(cwd), "tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(project),
        env=_env(base, project),
        check=False,
        timeout=120,
    )
    return proc.returncode, proc.stderr


def rows_hold(base):
    project, outside = build(base)
    bad = UNLINKED
    # (label, command, want rc[, the mark a refusal carries (MARK by default, None for an admitted row), the cwd relative to the project, a text the refusal must not carry])
    rows = [
        ("-c user.email", "git -c user.email=%s commit -m x" % bad, 2),
        ("-c USER.EMAIL, the key's case folded", "git -c USER.EMAIL=%s commit -m x" % bad, 2),
        ("-c author.email", "git -c author.email=%s commit -m x" % bad, 2),
        ("-c committer.email", "git -c committer.email=%s commit -m x" % bad, 2),
        ("--config-env=", "V=%s git --config-env=user.email=V commit -m x" % bad, 2),
        (
            "--config-env, the separate spelling",
            "V=%s git --config-env user.email=V commit -m x" % bad,
            2,
        ),
        ("--author", 'git commit --author="S <%s>" -m x' % bad, 2),
        # EACH COMMIT'S OWN `--author` (2026-12-09): the first commit's linked `--author` used to stand in for every commit's author, so a second commit into `side` with only its committer pinned went past with side's unlinked author (measured rc 0 before the fix).
        (
            "a linked --author on one commit does not vouch for the next",
            'git commit --author="F <%s>" -m a && git -C side -c committer.email=%s commit -m b'
            % (LINKED, LINKED),
            2,
        ),
        (
            "CONTROL: each commit's own linked --author",
            'git commit --author="F <%s>" -m a && git -C side -c committer.email=%s commit --author="F <%s>" -m b'
            % (LINKED, LINKED, LINKED),
            0,
        ),
        ("a -C chain into side", "git -C / -C %s/side commit -m x" % project, 2),
        (
            "--git-dir= and --work-tree= into side",
            "git --git-dir=side/.git --work-tree=side commit -m x",
            2,
        ),
        (
            "--git-dir and --work-tree into side",
            "git --git-dir side/.git --work-tree side commit -m x",
            2,
        ),
        ("a -C through a link and its ..", "git -C %s/link/.. commit -m x" % outside, 2),
        ("-c beside a -C chain", "git -C side -C .. -c author.email=%s commit -m x" % bad, 2),
        ("CONTROL: a plain commit", "git commit -m x", 0),
        ("CONTROL: -c author.email linked", "git -c author.email=%s commit -m x" % LINKED, 0),
        ("CONTROL: --work-tree <dir> keeps this repository", "git --work-tree side commit -m x", 0),
        (
            "CONTROL: an absolute -C restarts the chain here",
            "git -C side -C %s commit -m x" % project,
            0,
        ),
        # Read by text, bash's `cd` lands beside the link, a directory outside the checkout naming no repository, so the commit is elsewhere; read physically it would land in `side`, whose unlinked address refuses it (review e36ce592.2).
        (
            "CONTROL: bash's cd steps back from the link by text",
            "cd %s/link/.. && git commit -m x" % outside,
            0,
        ),
        ("cd -P steps through the link", "cd -P %s/link/.. && git commit -m x" % outside, 2),
        # EACH COMMIT IS READ ON ITS OWN (review e36ce592.1): an unknown word in one commit used to send every commit back to the text reading, which does not see `--config-env`. An unknown place costs that commit its `-C` alone; an unknown word an identity hangs on refuses.
        (
            "an unknown -C beside a readable --config-env commit",
            'git -C "$D" %s commit -m a; V=%s git --config-env=user.email=V commit -m b'
            % (PIN, bad),
            2,
        ),
        (
            "an unknown -C keeps the commit's own -c",
            'git -C "$D" -c author.email=%s -c committer.email=%s commit -m x' % (bad, LINKED),
            2,
        ),
        ("an unknown -c value", 'git -c user.email="$E" commit -m x', 2, DOUBT),
        (
            "an unknown --config-env variable",
            'V="$E" git --config-env=user.email=V commit -m x',
            2,
            DOUBT,
        ),
        ("an unknown identity variable", 'GIT_AUTHOR_EMAIL="$E" git commit -m x', 2, DOUBT),
        ("an unknown --git-dir", 'git --git-dir="$G" commit -m x', 2, DOUBT),
        ("--git-dir beside an unknown -C", 'git -C "$D" --git-dir=side/.git commit -m x', 2, DOUBT),
        # AN UNKNOWN PLACE FAILS CLOSED (review 2d6b257d.1): read at this checkout, `$D`'s own unlinked address was admitted. Only a commit whose words pin both sides is read without its place; `-c user.email` pins neither, since a repository's own `author.email` outranks it.
        ("an unknown -C alone", 'git -C "$D" commit -m x', 2, DOUBT),
        ("an unknown cd alone", 'cd "$D" && git commit -m x', 2, DOUBT),
        (
            "an unknown -C with -c user.email alone",
            'git -C "$D" -c user.email=%s commit -m x' % LINKED,
            2,
            DOUBT,
        ),
        (
            "an unknown -C with the author side alone pinned",
            'git -C "$D" -c author.email=%s commit -m x' % LINKED,
            2,
            DOUBT,
        ),
        (
            "an unknown -C with --author and no committer pin",
            'git -C "$D" commit --author="F <%s>" -m x' % LINKED,
            2,
            DOUBT,
        ),
        (
            "CONTROL: an unknown -C with both sides pinned by -c",
            'git -C "$D" %s commit -m x' % PIN,
            0,
        ),
        (
            "CONTROL: an unknown cd with both sides pinned by -c",
            'cd "$D" && git %s commit -m x' % PIN,
            0,
        ),
        (
            "CONTROL: an unknown -C pinned by --author and committer.email",
            'git -C "$D" -c committer.email=%s commit --author="F <%s>" -m x' % (LINKED, LINKED),
            0,
        ),
        (
            "CONTROL: an unknown -C pinned by the two variables",
            'GIT_AUTHOR_EMAIL=%s GIT_COMMITTER_EMAIL=%s git -C "$D" commit -m x' % (LINKED, LINKED),
            0,
        ),
        (
            "CONTROL: an unknown -C pinned by --config-env",
            'A=%s git -C "$D" --config-env=AUTHOR.EMAIL=A -c committer.email=%s commit -m x'
            % (LINKED, LINKED),
            0,
        ),
        (
            "an unknown -C pinned to an unlinked author",
            'git -C "$D" -c author.email=%s -c committer.email=%s commit -m x' % (bad, LINKED),
            2,
        ),
        # An unlinked `--author` pins the author side, and the address it pins is the one judged: `git var` never reads `--author`, so the override replaces the identity git resolved at `target` (review 7389f108.2).
        (
            "an unknown -C pinned by an unlinked --author",
            'git -C "$D" -c committer.email=%s commit --author="F <%s>" -m x' % (LINKED, bad),
            2,
        ),
        ("CONTROL: an unknown unrelated variable", 'FOO="$X" git commit -m x', 0),
        # A SUBDIRECTORY CWD (class sweep of 2026-12-02): the origins the refusal names are read where the commit lands, its `cd` composed onto the tool call's `cwd`. Resolved from the root, `cd ..` from `side/sub` read the root's parent, which names no repository, and the refusal named only the global file.
        ("subdir cwd: cd .. names side's own origin", "cd .. && git commit -m x", 2, ORIGIN, SUB),
        # Admitted because it lands in this checkout, whose identity is linked; landing in `side` its unlinked address would refuse. A row that answers rc 0 carries no mark (review c3fbe2c9.2).
        (
            "CONTROL subdir cwd: cd ../.. lands in this checkout",
            "cd ../.. && git commit -m x",
            0,
            None,
            SUB,
        ),
        # Where the refusal's origins are read: `cd ../..` from `side/sub` is this checkout, so side's own address is not named as the origin (an optional sixth element is a text the refusal must NOT carry).
        (
            "subdir cwd: cd ../.. reads this checkout's origins",
            "cd ../.. && git -c committer.email=%s commit -m x" % bad,
            2,
            MARK,
            SUB,
            ORIGIN,
        ),
    ]
    failures = 0
    for row in rows:
        label, cmd, want = str(row[0]), str(row[1]), int(str(row[2]))
        mark = row[3] if len(row) > 3 else (MARK if want else None)
        absent = row[5] if len(row) > 5 else None
        if (want == 0) != (mark is None):
            raise SystemExit("row %r: a refusal row carries a mark, an admitted row None" % label)
        rc, err = guard(base, cmd, project, project / row[4] if len(row) > 4 else project)
        ok = rc == want and (want == 0 or mark in err) and not (absent and absent in err)
        failures += not ok
        print("%s  %-52s rc=%d want=%d" % ("ok  " if ok else "FAIL", label, rc, want))
        if not ok:
            print("    %s" % "\n    ".join(err.strip().splitlines()[:4]))
    if failures:
        print("%d of %d rows failed" % (failures, len(rows)))
        return 1
    print(
        "all %d rows hold (%d refusals, %d controls)"
        % (len(rows), sum(r[2] == 2 for r in rows), sum(r[2] == 0 for r in rows))
    )
    return 0


# THE TIME BUDGET (2026-12-09: the guard was seen at 150% CPU during a commit on a loaded host). Measured on that day: the guard's own `run` takes a median 5.4 ms warm and about 12 ms cold, four git children for a plain `git commit -F <msg> -- <path>` (common dir, toplevel, `git var` twice), while the whole standalone dispatcher process takes 90 to 200 ms, of which about 60 ms is importing hookio, shellscan and traceback. The budget holds the guard's own share: its `run` median over BUDGET_RUNS in-process runs, and the git children one run spawns, counted beneath the chain's memo so a memo hit is not a spawn. A commit carrying its own `--author` asks git for its committer only.
BUDGET_RUNS = 7
BUDGET_MS = 300.0
BUDGET_SPAWNS = (
    ("git commit -F msg.txt -- a.py", 4),
    ('git commit --author="F <%s>" -F msg.txt -- a.py' % LINKED, 3),
)
BUDGET_CHILD = """
import importlib.util, json, statistics, subprocess, sys, time
spec = importlib.util.spec_from_file_location("budget_dispatch", sys.argv[1])
dispatch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dispatch)
real = subprocess.run
spawned = []
def counted(*args, **kwargs):
    spawned.append(args[0] if args else kwargs.get("args"))
    return real(*args, **kwargs)
subprocess.run = counted
payload = json.dumps({"tool_name": "Bash", "cwd": sys.argv[3], "tool_input": {"command": sys.argv[4]}})
times, rcs, spawns = [], [], []
for _ in range(int(sys.argv[5])):
    del spawned[:]
    started = time.perf_counter()
    rc, _out, _err = dispatch.run_one(sys.argv[2], payload)
    times.append((time.perf_counter() - started) * 1000)
    rcs.append(rc)
    spawns.append(len(spawned))
print(json.dumps({"median_ms": statistics.median(times), "rcs": rcs, "spawns": max(spawns)}))
"""


def budget_holds(base):
    """Each BUDGET_SPAWNS command, run BUDGET_RUNS times in one process: admitted, its `run` median under BUDGET_MS and its git children at most the pinned count."""
    project, _outside = build(base)
    failures = 0
    for cmd, most in BUDGET_SPAWNS:
        proc = subprocess.run(
            [
                sys.executable,
                "-c",
                BUDGET_CHILD,
                DISPATCH,
                STEM,
                str(project),
                cmd,
                str(BUDGET_RUNS),
            ],
            capture_output=True,
            text=True,
            cwd=str(project),
            env=_env(base, project),
            check=False,
            timeout=120,
        )
        if proc.returncode != 0:
            print(
                "FAIL  budget child for %r exited %d\n    %s"
                % (cmd, proc.returncode, proc.stderr.strip()[-400:])
            )
            failures += 1
            continue
        got = json.loads(proc.stdout.strip().splitlines()[-1])
        ok = got["median_ms"] < BUDGET_MS and got["spawns"] <= most and set(got["rcs"]) == {0}
        failures += not ok
        print(
            "%s  budget %-46s median %.1f ms (< %.0f), %d git children (<= %d), rcs %s"
            % (
                "ok  " if ok else "FAIL",
                cmd[:46],
                got["median_ms"],
                BUDGET_MS,
                got["spawns"],
                most,
                got["rcs"],
            )
        )
    return failures


def main():
    # Under the TMPDIR the suite is given, and removed whatever the rows answer: check:ci-guard-mutations refuses a pristine run that leaves an entry there.
    base = pathlib.Path(tempfile.mkdtemp(prefix="guard-unlinked-author-")).resolve()
    try:
        rc = rows_hold(base)
        budget = base / "budget"
        budget.mkdir()
        if budget_holds(budget):
            rc = 1
    finally:
        shutil.rmtree(base, ignore_errors=True)
    if base.exists():
        print("FAIL the fixture directory %s could not be removed" % base, file=sys.stderr)
        return 1
    return rc


if __name__ == "__main__":
    sys.exit(main())

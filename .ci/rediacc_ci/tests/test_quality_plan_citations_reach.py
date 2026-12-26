"""`check:ci-plan-citations` reads commit reachability once per run, with the per-call verdicts.

The gate spawned `git rev-parse` and `git merge-base --is-ancestor` for every object citation (2384 on 1121-1, 123 s of a 213 s run against a 120 s budget). `prime_commits` answers the same questions from one `rev-list` and one `cat-file --batch-check`. These cases pin both halves: the primed answers equal the per-call answers on reachable, origin/main-only, orphaned, missing, blob and tree tokens, and a run over N object citations makes a fixed handful of git calls.
"""

import pathlib
import subprocess

from rediacc_ci.dev import git_bounded
from rediacc_ci.quality import plan_citations as P


def _git(root: pathlib.Path, *args: str) -> str:
    r = subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=f", "-c", "user.email=f@invalid", *args],
        capture_output=True,
        text=True,
        check=True,
    )
    return r.stdout.strip()


def _repo(tmp_path: pathlib.Path, commits: int) -> tuple[pathlib.Path, list[str]]:
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-q", ".")
    shas = []
    for i in range(commits):
        (root / "f.txt").write_text("v%d\n" % i, encoding="utf-8")
        _git(root, "add", "-A")
        _git(root, "commit", "-qm", "c%d" % i)
        shas.append(_git(root, "rev-parse", "HEAD"))
    return root, shas


def _answers(root, tokens):
    return {
        t: (
            P.commit_is_reachable(root, t),
            P.commit_exists(root, t),
            P.unresolved(root, "object", t)[0],
        )
        for t in tokens
    }


def test_primed_reachability_matches_the_per_call_answers(tmp_path):
    root, shas = _repo(tmp_path, 3)
    tree = _git(root, "rev-parse", "HEAD^{tree}")
    blob = _git(root, "rev-parse", "HEAD:f.txt")
    orphan = _git(root, "commit-tree", tree, "-m", "orphan")
    # A commit reachable only from origin/main, never from HEAD.
    main_only = _git(root, "commit-tree", tree, "-p", shas[-1], "-m", "on main only")
    _git(root, "update-ref", "refs/remotes/origin/main", main_only)
    tokens = [
        shas[0],
        shas[1][:12],
        shas[2],
        main_only,
        main_only[:10],
        orphan,
        orphan[:12],
        "deadbeef" * 5,
        "deadbeef1234",
        blob,
        tree,
    ]
    P._PRIMED.clear()
    per_call = _answers(root, tokens)
    P.prime_commits(root, tokens)
    assert set(P._PRIMED[str(root)][1]) == set(tokens), "the batch answered every token"
    primed = _answers(root, tokens)
    P._PRIMED.clear()
    assert primed == per_call
    # The verdicts themselves, so an equality of two wrong answers cannot pass.
    assert per_call[shas[1][:12]][0]
    assert per_call[main_only][0]
    assert per_call[orphan] == (False, True, True)
    assert per_call["deadbeef" * 5] == (False, False, True)
    assert per_call[blob] == (False, False, False)


def test_a_run_over_many_object_citations_makes_a_handful_of_git_calls(tmp_path, monkeypatch):
    n = 40
    root, shas = _repo(tmp_path, n)
    rows = [("agent/plans/PLAN-x.md", i + 1, "landed at %s" % sha) for i, sha in enumerate(shas)]
    calls = []
    real = subprocess.run

    def counting(argv, *a, **kw):
        if argv and argv[0] == "git":
            calls.append(argv)
        return real(argv, *a, **kw)

    monkeypatch.setattr(P.subprocess, "run", counting)
    getattr(P, "_PRIMED", {}).clear()
    found = P.findings_for(root, rows)
    assert found == [], found
    assert len(calls) <= 5, "%d git calls for %d object citations: %s" % (
        len(calls),
        n,
        [c[3:5] for c in calls[:8]],
    )
    assert str(root) not in getattr(P, "_PRIMED", {}), (
        "the snapshot is dropped when the call returns"
    )


def _timed_out(monkeypatch):
    """Every bounded git call of plan_citations comes back as a timeout (rc 124, `timed_out`)."""

    def run(argv, **_kwargs):
        return git_bounded.GitResult(argv, git_bounded.TIMEOUT_RC, "", "timed out", timed_out=True)

    monkeypatch.setattr(P.git_bounded, "run", run)


def test_a_timed_out_cat_file_counts_every_id_as_missing(monkeypatch, tmp_path):
    """`_missing` must not read the empty stdout of a timed-out cat-file as none missing, which would skip the fetch silently."""
    _timed_out(monkeypatch)
    assert P._missing(tmp_path, ["a" * 40, "b" * 40]) == ["a" * 40, "b" * 40]


def test_a_timed_out_rev_list_leaves_the_reachable_objects_unread(monkeypatch, tmp_path):
    """A timed-out reachable-objects rev-list answers None, the failed-read value its caller already handles."""
    _timed_out(monkeypatch)
    monkeypatch.setattr(P, "reachability_refs", lambda _root: ["HEAD"])
    monkeypatch.setattr(P, "_rev", lambda _root, _ref: "0" * 40)
    P._REACHABLE_OBJECTS.clear()
    assert P._reachable_objects(tmp_path) is None


def test_a_correction_into_an_absent_submodule_stands_and_a_dead_one_does_not(tmp_path):
    """quality-branch checks out no submodule: a box corrected to `private/sub/x.ts:3` is not judged there, as a direct citation of it is not, while a correction to a dead path of this repository, and the same correction in a checkout that holds the submodule, are findings."""
    root = tmp_path / "repo"
    plan = root / "agent" / "plans" / "PLAN-z.md"
    plan.parent.mkdir(parents=True)
    (root / "package.json").write_text("{}", encoding="utf-8")

    def found(target, absent):
        plan.write_text(
            "- [x] T1 cites `Gone.tsx:50`.\n  (corrected 2026-12-20, lead) Gone.tsx:50 now at %s\n"
            % target,
            encoding="utf-8",
        )
        rows = [("agent/plans/PLAN-z.md", 1, plan.read_text(encoding="utf-8").splitlines()[0])]
        return [f[3] for f in P.findings_for(root, rows, absent)]

    assert found("private/sub/x.ts:3", ("private/sub",)) == []
    assert found("private/sub/x.ts:3", ()) == ["Gone.tsx:50"]
    assert found("src/dead.ts:3", ("private/sub",)) == ["Gone.tsx:50"]

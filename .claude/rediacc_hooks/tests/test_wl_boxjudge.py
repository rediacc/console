"""The landing judge of one plan box (agent/plans/PLAN-box-lease-binding.md D4, box BB4).

`wl_boxjudge` reads a box's landed diff, limited to the box's `Owns:` globs, with its Accept results, asks one schema-constrained model call for a verdict, and lets code decide: a tick needs every Accept command at rc 0, every clause covered by trailers or progress rows, and a validated `tick` whose `met` clauses all anchor on a line of the supplied diff. Every model call here is a fake (`call=`) or a stub `claude` on PATH; no test spends a token.

Control: with the anchor check switched off, the answer whose anchor lies outside the diff ticks.
"""

from __future__ import annotations

import json
import pathlib
import subprocess
import sys

import pytest

from rediacc_hooks.tests import wlfix

J = wlfix.import_wl("wl_boxjudge")
M = wlfix.import_wl("wl_models")

BLOCK = (
    "- [ ] Q1 [writer] add the greeting to src/app.py and keep docs untouched; tests first.\n"
    "  Owns: src/**\n"
    "  Accept: `python3 -c pass` rc 0."
)
PLAN = "PLAN-judge-fixture.md"
SIG = "abcd1234"


def _git(repo, *argv):
    done = subprocess.run(
        ["git", "-C", str(repo), *argv], capture_output=True, text=True, check=True
    )
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    _git(root, "config", "user.email", "t@example.invalid")
    _git(root, "config", "user.name", "t")
    (root / "src").mkdir()
    (root / "src" / "app.py").write_text("def main():\n    return 0\n", encoding="utf-8")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "base")
    (root / "src" / "app.py").write_text(
        "def main():\n    print('hello')\n    return 0\n", encoding="utf-8"
    )
    (root / "docs").mkdir()
    (root / "docs" / "notes.md").write_text("outside the box\n", encoding="utf-8")
    _git(root, "add", "-A")
    _git(
        root,
        "commit",
        "-q",
        "-m",
        "feat: greet\n\nPlan-Box: %s#%s clauses=all" % (PLAN, SIG),
    )
    return root


def _input(repo, *, accept_rc=0, covered=True, cap=J.MAX_PROMPT):
    sha = _git(repo, "rev-parse", "HEAD")
    return J.build_input(
        plan=PLAN,
        sig=SIG,
        block=BLOCK,
        plan_owns=("**",),
        commits=[J.Landed(sha=sha, repo=str(repo))],
        accept=[J.Accept(command="python3 -c pass", rc=accept_rc, output="ok")],
        covered=covered,
        cap=cap,
    )


def _answer(anchor="src/app.py:2", verdict="tick"):
    return {
        "verdict": verdict,
        "clauses": [{"clause": "add the greeting", "state": "met", "anchor": anchor}],
        "remaining": "",
        "note": "the greeting is printed",
        "owed": "code",
    }


class FakeModel:
    """The model seam: records each prompt and answers with a canned (structured, why, cost)."""

    def __init__(self, structured=None, why=""):
        self.structured = structured
        self.why = why
        self.prompts = []

    def __call__(self, prompt, **_kw):
        self.prompts.append(prompt)
        return self.structured, self.why, {"usd": 0.01, "calls": 1, "seconds": 0.1}


def _judge(inp, fake, tmp_path):
    return J.judge(inp, call=fake, cache_dir=tmp_path / "cache")


# ---------------------------------------------------------------- the input builder


def test_the_diff_is_limited_to_the_box_owns_and_names_the_rest(repo):
    inp = _input(repo)
    assert "src/app.py" in inp.diff
    assert "print('hello')" in inp.diff
    assert "outside the box" not in inp.diff
    assert inp.outside == ("docs/notes.md",)
    assert ("src/app.py", 2) in inp.anchors
    assert not inp.capped
    prompt = J.render_prompt(inp)
    assert "docs/notes.md" in prompt
    assert BLOCK.splitlines()[0] in prompt
    assert "python3 -c pass" in prompt
    assert "rc=0" in prompt


def test_the_plan_owns_serves_a_box_with_no_owns_line(repo):
    sha = _git(repo, "rev-parse", "HEAD")
    inp = J.build_input(
        plan=PLAN,
        sig=SIG,
        block=BLOCK.replace("  Owns: src/**\n", ""),
        plan_owns=("docs/**",),
        commits=[J.Landed(sha=sha, repo=str(repo))],
        accept=[],
        covered=True,
    )
    assert "outside the box" in inp.diff
    assert "print('hello')" not in inp.diff
    assert inp.outside == ("src/app.py",)


def test_the_cap_cuts_the_diff_and_marks_it(repo):
    inp = _input(repo, cap=len(J.render_prompt(_input(repo))) - 40)
    assert inp.capped
    assert J.CUT_MARK in inp.diff
    assert len(J.render_prompt(inp)) <= len(J.render_prompt(_input(repo)))


def test_accept_output_keeps_its_last_two_thousand_characters():
    acc = J.Accept(command="x", rc=0, output="a" * 5000 + "TAIL")
    assert J.clip_accept(acc).output.endswith("TAIL")
    assert len(J.clip_accept(acc).output) == J.ACCEPT_TAIL


# ---------------------------------------------------------------- the three-condition rule


def test_a_tick_with_valid_anchors_accept_rc0_and_covered_clauses_ticks(repo, tmp_path):
    got = _judge(_input(repo), FakeModel(_answer()), tmp_path)
    assert got.outcome == "tick", got
    assert got.clauses[0]["state"] == "met"
    assert "fileline:src/app.py:2" in J.evidence_pointers(got)


@pytest.mark.parametrize(
    "filler",
    [
        "none",
        "None.",
        "n/a",
        "N/A",
        "na",
        "nil",
        "nothing",
        "-",
        "--",
        "no remaining",
        "no remaining clauses",
        "nothing remaining",
        "nothing remains",
    ],
)
def test_a_tick_whose_remaining_field_says_none_still_ticks(repo, tmp_path, filler):
    # #afb9d95d: "model tick, N/N met" was recorded as partial with the reason "none", the model's own filler.
    ans = _answer()
    ans["remaining"] = filler
    got = _judge(_input(repo), FakeModel(ans), tmp_path)
    assert got.outcome == "tick", got
    assert "none" not in " ".join(got.remaining).lower()


def test_a_partial_verdict_with_a_filler_remaining_keeps_a_reason(repo, tmp_path):
    # The filler is dropped, but the partial must not be recorded with an empty reason list.
    ans = _answer()
    ans["verdict"] = "partial"
    ans["remaining"] = "none"
    got = _judge(_input(repo), FakeModel(ans), tmp_path)
    assert got.outcome == "partial"
    assert got.remaining == ("the model judged partial and named nothing remaining",)


def test_a_partial_verdict_with_a_real_remaining_keeps_only_that_reason(repo, tmp_path):
    ans = _answer()
    ans["verdict"] = "partial"
    ans["remaining"] = "the farewell is still missing"
    got = _judge(_input(repo), FakeModel(ans), tmp_path)
    assert got.remaining == ("the farewell is still missing",)


def test_a_real_remaining_text_still_demotes_the_tick(repo, tmp_path):
    ans = _answer()
    ans["remaining"] = "the farewell is still missing"
    got = _judge(_input(repo), FakeModel(ans), tmp_path)
    assert got.outcome == "partial"
    assert "the farewell is still missing" in got.remaining


def test_an_anchor_outside_the_diff_demotes_the_tick_to_partial(repo, tmp_path):
    got = _judge(_input(repo), FakeModel(_answer(anchor="docs/notes.md:1")), tmp_path)
    assert got.outcome == "partial"
    assert got.clauses[0]["state"] == "unverifiable"
    assert got.model_verdict == "tick"


def test_an_anchor_on_a_line_the_diff_does_not_show_demotes(repo, tmp_path):
    got = _judge(_input(repo), FakeModel(_answer(anchor="src/app.py:40")), tmp_path)
    assert got.outcome == "partial"


def test_an_accept_command_at_rc1_demotes_the_tick_to_partial(repo, tmp_path):
    got = _judge(_input(repo, accept_rc=1), FakeModel(_answer()), tmp_path)
    assert got.outcome == "partial"
    assert got.owed == "code"
    assert any("python3 -c pass" in r for r in got.remaining)


def test_an_uncovered_clause_demotes_the_tick_to_partial(repo, tmp_path):
    got = _judge(_input(repo, covered=False), FakeModel(_answer()), tmp_path)
    assert got.outcome == "partial"
    assert any("trailer" in r for r in got.remaining)


def _capped_input(repo):
    """The HEAD commit grown by a long tail in the same file, so the cap cuts the tail and keeps the greeting line."""
    app = repo / "src" / "app.py"
    app.write_text(
        app.read_text(encoding="utf-8") + "".join("# pad %d\n" % i for i in range(40)),
        encoding="utf-8",
    )
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "--amend", "--no-edit")
    return _input(repo, cap=len(J.render_prompt(_input(repo))) - 40)


def test_a_capped_diff_with_every_clause_met_on_a_shown_line_still_ticks(repo, tmp_path):
    inp = _capped_input(repo)
    assert inp.capped
    assert ("src/app.py", 2) in inp.anchors
    got = _judge(inp, FakeModel(_answer()), tmp_path)
    assert got.outcome == "tick", got
    assert not any("cap" in r for r in got.remaining)


def test_a_capped_diff_demotes_a_clause_whose_anchor_was_cut_away(repo, tmp_path):
    inp = _capped_input(repo)
    assert ("src/app.py", 43) not in inp.anchors
    got = _judge(inp, FakeModel(_answer(anchor="src/app.py:43")), tmp_path)
    assert got.outcome == "partial"
    assert got.clauses[0]["state"] == "unverifiable"


def test_a_clause_from_the_clause_map_the_answer_omits_demotes(repo, tmp_path):
    sha = _git(repo, "rev-parse", "HEAD")
    inp = J.build_input(
        plan=PLAN,
        sig=SIG,
        block=BLOCK,
        plan_owns=("**",),
        commits=[J.Landed(sha=sha, repo=str(repo))],
        accept=[],
        covered=True,
        clauses=[{"id": "c1", "text": "greet"}, {"id": "c2", "text": "test"}],
    )
    answer = _answer()
    answer["clauses"][0]["clause"] = "c1"
    got = _judge(inp, FakeModel(answer), tmp_path)
    assert got.outcome == "partial"
    assert any("c2" in r for r in got.remaining)


def test_not_done_stays_not_done(repo, tmp_path):
    ans = _answer(verdict="not-done")
    ans["clauses"][0]["state"] = "unmet"
    got = _judge(_input(repo), FakeModel(ans), tmp_path)
    assert got.outcome == "not-done"


# ---------------------------------------------------------------- unjudged


def test_a_timeout_is_unjudged(repo, tmp_path):
    got = _judge(_input(repo), FakeModel(None, "model call timed out after 180s"), tmp_path)
    assert got.outcome == "unjudged"
    assert "timed out" in got.why


@pytest.mark.parametrize(
    "bad",
    [
        "not a dict",
        {"verdict": "maybe", "clauses": [], "remaining": "", "note": ""},
        {"verdict": "tick", "clauses": "all of them", "remaining": "", "note": ""},
        {"verdict": "tick", "clauses": [{"state": "met"}], "remaining": "", "note": ""},
    ],
)
def test_an_invalid_answer_is_unjudged(repo, tmp_path, bad):
    got = _judge(_input(repo), FakeModel(bad), tmp_path)
    assert got.outcome == "unjudged"
    assert got.why


def test_an_unjudged_answer_is_not_cached(repo, tmp_path):
    fake = FakeModel(None, "model call timed out after 180s")
    _judge(_input(repo), fake, tmp_path)
    _judge(_input(repo), fake, tmp_path)
    assert len(fake.prompts) == 2


# ---------------------------------------------------------------- the cache


def test_an_identical_second_call_makes_no_model_call(repo, tmp_path):
    fake = FakeModel(_answer())
    first = _judge(_input(repo), fake, tmp_path)
    second = _judge(_input(repo), fake, tmp_path)
    assert len(fake.prompts) == 1
    assert second.cached
    assert not first.cached
    assert second.outcome == first.outcome == "tick"


def test_a_changed_accept_result_misses_the_cache(repo, tmp_path):
    fake = FakeModel(_answer())
    _judge(_input(repo), fake, tmp_path)
    _judge(_input(repo, accept_rc=1), fake, tmp_path)
    assert len(fake.prompts) == 2


def test_judge_many_runs_each_box_once(repo, tmp_path):
    fake = FakeModel(_answer())
    out = J.judge_many(
        [_input(repo), _input(repo, accept_rc=1)], call=fake, cache_dir=tmp_path / "c"
    )
    assert [j.outcome for j in out] == ["tick", "partial"]


# ---------------------------------------------------------------- control


def test_control_without_the_anchor_check_the_bad_anchor_ticks(repo, tmp_path, monkeypatch):
    monkeypatch.setattr(J, "anchor_in_diff", lambda _anchor, _anchors: True)
    got = _judge(_input(repo), FakeModel(_answer(anchor="docs/notes.md:1")), tmp_path)
    assert got.outcome == "tick"


# ---------------------------------------------------------------- the real launch path, against a stub `claude`

STUB = r"""#!/usr/bin/env python3
import json, os, sys, time
sys.stdin.read()
with open(os.environ["STUB_SEEN"], "w") as fh:
    json.dump(sys.argv[1:], fh)
if os.environ.get("STUB_SLEEP"):
    time.sleep(float(os.environ["STUB_SLEEP"]))
print(json.dumps({"is_error": False, "total_cost_usd": 0.02, "structured_output": json.loads(os.environ["STUB_ANSWER"])}))
"""


@pytest.fixture
def stub(tmp_path, monkeypatch):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    script = bindir / "claude"
    script.write_text(STUB, encoding="utf-8")
    script.chmod(0o755)
    seen = tmp_path / "seen.json"
    monkeypatch.setenv(
        "PATH", "%s:%s:/usr/bin:/bin" % (bindir, pathlib.Path(sys.executable).parent)
    )
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    monkeypatch.setenv("STUB_SEEN", str(seen))
    monkeypatch.setenv("STUB_ANSWER", json.dumps(_answer()))
    return seen


def test_the_real_call_is_tool_less_sonnet_with_the_budget(repo, tmp_path, stub):
    got = J.judge(_input(repo), cache_dir=tmp_path / "cache")
    assert got.outcome == "tick", got.why
    argv = json.loads(stub.read_text())
    assert argv[argv.index("--model") + 1] == M.sonnet_model()
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--max-budget-usd") + 1] == "0.5"
    assert json.loads(argv[argv.index("--json-schema") + 1]) == J.SCHEMA
    assert got.cost
    assert got.cost["usd"] == pytest.approx(0.02)


@pytest.mark.usefixtures("stub")
def test_the_real_call_timing_out_is_unjudged(repo, tmp_path, monkeypatch):
    monkeypatch.setenv("STUB_SLEEP", "5")
    got = J.judge(_input(repo), cache_dir=tmp_path / "cache", timeout_s=1)
    assert got.outcome == "unjudged"
    assert "timed out" in got.why


def test_sonnet_model_is_a_sonnet_name():
    assert "sonnet" in M.sonnet_model()


# ---------------------------------------------------------------- the owed kind


def _partial_answer(unmet_owed, top="code"):
    return {
        "verdict": "partial",
        "clauses": [
            {"clause": "C1", "state": "met", "anchor": "src/app.py:2", "owed": "code"},
            {"clause": "C5", "state": "unverifiable", "anchor": "", "owed": unmet_owed},
        ],
        "remaining": "C5 needs the release tag of the conformance run",
        "note": "C5 waits on a run",
        "owed": top,
    }


def test_a_box_whose_only_unmet_clause_needs_a_live_run_owes_live(repo, tmp_path):
    inp = _input(repo, covered=False)
    got = _judge(inp, FakeModel(_partial_answer("live")), tmp_path)
    assert got.outcome == "partial"
    assert got.owed == "live", got


def test_control_an_unmet_code_clause_keeps_owed_code(repo, tmp_path):
    got = _judge(_input(repo, covered=False), FakeModel(_partial_answer("code", "live")), tmp_path)
    assert got.owed == "code", got


def test_a_live_clause_beside_an_unmet_code_clause_owes_code(repo, tmp_path):
    answer = _partial_answer("live")
    answer["clauses"].append({"clause": "C6", "state": "unmet", "anchor": "", "owed": "code"})
    got = _judge(_input(repo, covered=False), FakeModel(answer), tmp_path)
    assert got.owed == "code", got


def test_a_live_owed_box_naming_one_target_records_it(repo, tmp_path):
    inp = _input(repo, covered=False)
    inp = J.dataclasses.replace(inp, block=inp.block + "\n  C5 runs on hostinger.")
    got = _judge(inp, FakeModel(_partial_answer("live")), tmp_path)
    assert got.owed == "live", got
    assert got.target == "hostinger", got


def test_a_failed_accept_command_owes_code_whatever_the_clauses_say(repo, tmp_path):
    got = _judge(_input(repo, accept_rc=1), FakeModel(_partial_answer("live")), tmp_path)
    assert got.owed == "code", got


# ---------------------------------------------------------------- the outside diff (FD4, bca672536c)


def _commit_outside(repo, message, files):
    for rel, text in files.items():
        path = repo / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


def _outside_input(repo, sha):
    return J.build_input(
        plan=PLAN,
        sig=SIG,
        block=BLOCK,
        plan_owns=("**",),
        commits=[J.Landed(sha=sha, repo=str(repo))],
        accept=[],
        covered=True,
    )


def test_an_empty_in_owns_diff_shows_the_outside_diff(repo):
    sha = _commit_outside(
        repo,
        "fix: serve the box elsewhere\n\nPlan-Box: %s#%s clauses=all" % (PLAN, SIG),
        {"lib/redactor.ts": "export const strip = 1;\n", "lib/redactor.test.ts": "it('strips');\n"},
    )
    inp = _outside_input(repo, sha)
    assert inp.diff == ""
    assert set(inp.shown_outside) == {"lib/redactor.ts", "lib/redactor.test.ts"}
    assert "export const strip = 1;" in inp.outside_diff
    assert ("lib/redactor.ts", 1) in inp.anchors
    prompt = J.render_prompt(inp)
    assert "OUTSIDE the box's Owns" in prompt
    assert "export const strip = 1;" in prompt


def test_a_non_empty_in_owns_diff_keeps_the_names_only_listing(repo):
    inp = _input(repo)
    assert getattr(inp, "shown_outside", ()) == ()
    assert getattr(inp, "outside_diff", "") == ""
    prompt = J.render_prompt(inp)
    assert "Landed diff OUTSIDE the box's Owns" not in prompt
    assert "docs/notes.md" in prompt
    assert inp.outside == ("docs/notes.md",)


def test_an_owns_reported_file_is_always_shown(repo):
    sha = _commit_outside(
        repo,
        "feat: greet louder\n\nPlan-Box: %s#%s clauses=all\nOwns-Reported: lib/helper.py"
        % (PLAN, SIG),
        {
            "src/app.py": "def main():\n    print('HELLO')\n    return 0\n",
            "lib/helper.py": "LOUD = True\n",
            "docs/other.md": "unreported\n",
        },
    )
    inp = _outside_input(repo, sha)
    assert "print('HELLO')" in inp.diff
    assert inp.shown_outside == ("lib/helper.py",)
    assert "LOUD = True" in inp.outside_diff
    assert "unreported" not in inp.outside_diff
    assert set(inp.outside) == {"lib/helper.py", "docs/other.md"}


def test_showing_the_outside_diff_changes_the_cache_key(repo):
    sha = _commit_outside(
        repo,
        "fix: elsewhere\n\nPlan-Box: %s#%s clauses=all" % (PLAN, SIG),
        {"lib/redactor.ts": "export const strip = 1;\n"},
    )
    inp = _outside_input(repo, sha)
    names_only = J.dataclasses.replace(inp, shown_outside=(), outside_diff="")
    assert J.cache_key(inp) != J.cache_key(names_only)


def test_the_cap_cuts_the_outside_diff_and_marks_it(repo):
    sha = _commit_outside(
        repo,
        "fix: elsewhere\n\nPlan-Box: %s#%s clauses=all" % (PLAN, SIG),
        {"lib/big.ts": "".join("export const v%d = %d;\n" % (i, i) for i in range(400))},
    )
    whole = _outside_input(repo, sha)
    cap = len(J.render_prompt(whole)) - 500
    inp = J.build_input(
        plan=PLAN,
        sig=SIG,
        block=BLOCK,
        plan_owns=("**",),
        commits=[J.Landed(sha=sha, repo=str(repo))],
        accept=[],
        covered=True,
        cap=cap,
    )
    assert inp.capped
    assert J.CUT_MARK in inp.outside_diff
    assert len(J.render_prompt(inp)) <= cap


def test_fit_never_exceeds_a_room_smaller_than_the_cut_mark():
    text = "line one\nline two\n" * 50
    for room in (0, 10, len(J.CUT_MARK) - 1):
        got, cut = J._fit(text, room)
        assert cut, room
        assert len(got) <= room, (room, len(got))
    got, cut = J._fit(text, len(J.CUT_MARK) + 20)
    assert cut
    assert got.endswith(J.CUT_MARK)
    assert len(got) <= len(J.CUT_MARK) + 20
    assert J._fit("short", 10) == ("short", False)


def test_an_unreadable_commit_message_is_said_on_stderr_and_drops_the_reported_files(
    repo, monkeypatch, capsys
):
    sha = _commit_outside(
        repo,
        "fix: elsewhere\n\nPlan-Box: %s#%s clauses=all\nOwns-Reported: lib/a.py" % (PLAN, SIG),
        {"lib/a.py": "A = 1\n"},
    )
    real = J._git

    def broken(root, *argv):
        if argv[:2] == ("show", "-s"):
            raise RuntimeError("git show: boom")
        return real(root, *argv)

    monkeypatch.setattr(J, "_git", broken)
    assert J._reported_patterns(J.Landed(sha=sha, repo=str(repo))) == []
    assert "cannot read" in capsys.readouterr().err
    monkeypatch.setattr(J, "_git", real)
    assert J._reported_patterns(J.Landed(sha=sha, repo=str(repo)))
    assert capsys.readouterr().err == ""


def _row(owed, state="unmet"):
    return {"clause": "C", "state": state, "anchor": "", "owed": owed}


def _kind(rows, *, omitted=False, live_box=True):
    return J._owed_kind(rows, omitted=omitted, code_side=[], fallback="code", live_box=live_box)


def test_a_live_box_turns_a_judged_code_clause_into_live():
    assert _kind([_row("code"), _row("live")]) == "live"


def test_a_live_box_keeps_the_ci_kind_of_a_ci_only_unmet_clause():
    assert _kind([_row("ci")]) == "ci"
    assert _kind([_row("post-push"), _row("operator")]) == "post-push"


def test_a_live_box_keeps_ci_beside_a_code_clause_unless_a_live_one_is_unmet():
    assert _kind([_row("code"), _row("ci")]) == "ci"
    assert _kind([_row("code"), _row("operator")]) == "operator"
    assert _kind([_row("code"), _row("ci"), _row("live")]) == "live"


def test_a_clause_the_model_left_unjudged_still_owes_code_in_a_live_box():
    assert _kind([_row("live")], omitted=True) == "code"


def test_an_unjudged_clause_beside_judged_code_and_ci_owes_code_in_a_live_box():
    assert _kind([_row("code"), _row("ci")], omitted=True) == "code"
    assert _kind([_row("code"), _row("live")], omitted=True) == "code"


def test_control_the_same_judged_rows_without_an_unjudged_clause_keep_ci():
    assert _kind([_row("code"), _row("ci")], omitted=False) == "ci"


def test_control_a_non_live_box_with_a_code_clause_owes_code():
    assert _kind([_row("code"), _row("live")], live_box=False) == "code"


def test_the_untagged_heuristic_needs_every_unmet_clause_to_name_a_run():
    block = "- [ ] Q1 [writer] run it.\n  Owns: x/**"
    assert J._live_box(block, ["run testrun.e2e on the fleet", "vm:check passes"])
    assert not J._live_box(block, ["run testrun.e2e on the fleet", "fix the parser"])
    assert not J._live_box(block, [])


def test_a_code_clause_that_only_mentions_ceph_is_not_a_run():
    assert not J._names_live("fix the ceph status parser to read the new json")
    assert J._names_live("the suite runs on the ceph cluster")

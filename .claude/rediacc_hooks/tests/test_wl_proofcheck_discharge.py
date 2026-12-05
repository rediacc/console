"""A proof demand is discharged by the proof the session really ran (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.3).

The demand carries the instruction's gate names and paths. Beside the original shape-cluster diff, a Bash call with its result back discharges it when it runs the gate or reads a scope path through `git show <rev>:<path>`, and so does a worklist `--update` or `--tick` whose text starts with PROOF and names a scope path. Each fixture has a control that keeps the demand.
"""

from __future__ import annotations

import datetime
import json
import time

import pytest

from rediacc_hooks.tests import wlfix

PF = wlfix.import_wl("wl_proofcheck")

SCOPE = "packages/www/public/search-index*.json"
INSTRUCTION = (
    "Run check:ci-search-index and compare packages/www/public/search-index.json before and after."
)
CLI_SCOPE = "packages/cli/src/contract/cli.json"
STARTED = time.time() - 600


def stamp(offset_s):
    return datetime.datetime.fromtimestamp(STARTED + offset_s, datetime.UTC).isoformat()


def transcript(tmp_path, calls, answered=True, offset_s=60):
    """A lead transcript holding one Bash call per command in `calls`, each answered when `answered`."""
    rows = []
    for n, command in enumerate(calls):
        rows.append(
            {
                "type": "assistant",
                "timestamp": stamp(offset_s + n),
                "message": {
                    "content": [
                        {
                            "type": "tool_use",
                            "id": "toolu_%d" % n,
                            "name": "Bash",
                            "input": {"command": command},
                        }
                    ]
                },
            }
        )
        if answered:
            rows.append(
                {
                    "type": "user",
                    "timestamp": stamp(offset_s + n),
                    "message": {
                        "content": [
                            {"type": "tool_result", "tool_use_id": "toolu_%d" % n, "content": "ok"}
                        ]
                    },
                }
            )
    path = tmp_path / "lead.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return str(path)


def demand(scope=SCOPE, instruction=INSTRUCTION, **extra):
    payload = {"transform_kind": "regenerated index", "scope": scope, "instruction": instruction}
    return dict(PF.demand_record(payload), fires=1, at=STARTED, first_at=STARTED, **extra)


def test_the_demand_stores_the_instructions_gate_and_paths():
    got = PF.demand_record({"transform_kind": "t", "scope": SCOPE, "instruction": INSTRUCTION})
    assert got["gates"] == ["check:ci-search-index"]
    assert got["paths"] == ["packages/www/public/search-index.json"]
    assert got["scope"] == SCOPE
    script = PF.demand_record(
        {
            "transform_kind": "t",
            "scope": SCOPE,
            "instruction": "Run .ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 a/b.md",
        }
    )
    assert script["gates"] == [".ci/scripts/quality/shape_cluster_diff.py"]
    assert script["paths"] == ["a/b.md"]


def test_running_the_named_gate_with_its_result_discharges_the_02_51_demand(tmp_path):
    tx = transcript(tmp_path, ["npx tsx scripts/ci-runner/run.ts --only check:ci-search-index"])
    assert PF.proof_evidenced(demand(), tx) is True
    # CONTROL: the same call with no result back keeps the demand.
    assert (
        PF.proof_evidenced(
            demand(), transcript(tmp_path, ["run.ts --only check:ci-search-index"], answered=False)
        )
        is False
    )
    # CONTROL: another gate keeps it.
    assert (
        PF.proof_evidenced(demand(), transcript(tmp_path, ["run.ts --only check:ci-other"]))
        is False
    )
    # CONTROL: a prefix of the gate id is not the gate.
    assert (
        PF.proof_evidenced(demand(), transcript(tmp_path, ["run.ts --only check:ci-search"]))
        is False
    )


def test_a_call_before_the_demand_does_not_discharge_it(tmp_path):
    tx = transcript(tmp_path, ["run.ts --only check:ci-search-index"], offset_s=-120)
    assert PF.proof_evidenced(demand(), tx) is False


def test_a_git_show_of_a_scope_path_discharges_and_an_unrelated_path_keeps_it(tmp_path):
    read = transcript(tmp_path, ["git show HEAD~1:packages/www/public/search-index.json | head"])
    assert PF.proof_evidenced(demand(), read) is True
    other = transcript(tmp_path, ["git show HEAD~1:packages/cli/src/other.ts | head"])
    assert PF.proof_evidenced(demand(), other) is False
    # CONTROL: a plain read of the scope path, with no rev, is not the before-and-after proof.
    plain = transcript(tmp_path, ["cat packages/www/public/search-index.json"])
    assert PF.proof_evidenced(demand(), plain) is False


def test_a_show_of_a_root_file_with_the_same_name_keeps_a_demand_over_a_nested_path(tmp_path):
    """Review b7a892fa.3: `HEAD~1:cli.json` is the repository root's file, not the nested contract."""
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    root_file = transcript(tmp_path, ["git show HEAD~1:cli.json | head"])
    assert PF.proof_evidenced(cli_demand, root_file) is False
    # CONTROL: the full path still discharges.
    nested = transcript(tmp_path, [f"git show HEAD~1:{CLI_SCOPE} | head"])
    assert PF.proof_evidenced(cli_demand, nested) is True


def test_a_show_of_a_nested_path_with_a_bare_scope_name_keeps_the_demand(tmp_path):
    """Review 5b0775e8.1/.2: a scope spelled `cli.json` is not discharged by another directory's `cli.json`."""
    bare = demand(scope="cli.json", instruction="Diff the generated contract.")
    other = transcript(tmp_path, ["git show HEAD~1:packages/other/cli.json | head"])
    assert PF.proof_evidenced(bare, other) is False
    # CONTROL: the root file of that name is the scope itself.
    root = transcript(tmp_path, ["git show HEAD~1:cli.json | head"])
    assert PF.proof_evidenced(bare, root) is True


def test_a_proof_note_wrapping_the_name_in_backticks_or_marks_discharges(tmp_path):
    """Review 5b0775e8.3: `a.md`, a.md? and a.md! name the file as a.md does."""
    md_demand = demand(scope="docs/a.md", instruction="Diff the page.")
    for spelled in ("`a.md`", "a.md?", "a.md!", "(`a.md`)"):
        cmd = f".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF {spelled} compared'"
        assert PF.proof_evidenced(md_demand, transcript(tmp_path, [cmd])) is True, spelled
    # CONTROL: a longer name in backticks still keeps the demand.
    longer = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF `data.md` compared'"
    assert PF.proof_evidenced(md_demand, transcript(tmp_path, [longer])) is False


def test_a_proof_note_naming_a_longer_file_name_keeps_the_demand(tmp_path):
    """Review b7a892fa.4: `data.md` contains `a.md` as text only."""
    md_demand = demand(scope="docs/a.md", instruction="Diff the page.")
    longer = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF data.md compared'"
    assert PF.proof_evidenced(md_demand, transcript(tmp_path, [longer])) is False
    # CONTROL: the exact name, with trailing punctuation, discharges.
    exact = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF a.md compared.'"
    assert PF.proof_evidenced(md_demand, transcript(tmp_path, [exact])) is True


def test_a_shape_cluster_diff_on_an_instruction_path_outside_the_scope_discharges(tmp_path):
    """Review b7a892fa.5: the instruction's own paths count beside the scope, as the docstring now says."""
    wide = demand(scope="packages/www/public/search-index*.json")
    tx = transcript(
        tmp_path,
        [
            ".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/www/public/search-index.json"
        ],
    )
    assert PF.proof_evidenced(wide, tx) is True
    elsewhere = transcript(
        tmp_path, [".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/x/other.json"]
    )
    assert PF.proof_evidenced(wide, elsewhere) is False


def test_a_proof_tick_naming_a_scope_path_discharges_the_19_57_demand(tmp_path):
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    tick = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF structural diff of cli.json: 0 removed keys'"
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [tick])) is True
    update = ".claude/hooks/stop/worklist.py --update d778be9d abc12345 'PROOF cli.json compared, same shape'"
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [update])) is True


@pytest.mark.parametrize(
    "command",
    [
        ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'done, cli.json regenerated'",
        ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF other.json compared'",
        ".claude/hooks/stop/worklist.py --add d778be9d 'PROOF cli.json compared'",
        "echo --tick d778be9d abc12345 'PROOF cli.json compared'",
    ],
)
def test_a_note_that_is_not_a_proof_of_the_scope_keeps_the_demand(tmp_path, command):
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [command])) is False


def test_the_shape_cluster_diff_on_the_scope_still_discharges(tmp_path):
    tx = transcript(
        tmp_path,
        [
            ".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/www/public/search-index.json"
        ],
    )
    assert PF.proof_evidenced(demand(), tx) is True


def test_an_old_demand_without_gates_or_paths_still_reads_by_scope(tmp_path):
    old = {
        "transform_kind": "t",
        "scope": "packages/x/y.md",
        "fires": 1,
        "at": STARTED,
        "first_at": STARTED,
    }
    tx = transcript(
        tmp_path, [".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/x/y.md"]
    )
    assert PF.proof_evidenced(old, tx) is True
    assert (
        PF.proof_evidenced(old, transcript(tmp_path, ["run.ts --only check:ci-search-index"]))
        is False
    )


# ---- review b7a892fa: only an executed command discharges ------------------------------------------

CLI_DEMAND_ARGS = {"scope": CLI_SCOPE, "instruction": "Diff the generated contract."}


@pytest.mark.parametrize(
    "command",
    [
        "grep -r check:ci-search-index scripts/",
        "echo check:ci-search-index",
        "git commit -m 'ran check:ci-search-index' -- a.txt",
        "cat notes.txt | grep check:ci-search-index",
        "echo run && echo done; printf '%s' check:ci-search-index",
    ],
)
def test_a_call_that_only_mentions_the_gate_keeps_the_demand(tmp_path, command):
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is False


@pytest.mark.parametrize(
    "command",
    [
        "npm run check:ci-search-index",
        "npx tsx scripts/ci-runner/run.ts --only check:ci-search-index",
        "cd packages/www && npx tsx run.ts --only check:ci-search-index | tail -3",
        "FOO=1 npm run check:ci-search-index; echo rc=$?",
        "true && tsx scripts/ci-runner/run.ts --only check:ci-search-index",
    ],
)
def test_a_real_invocation_of_the_gate_still_discharges(tmp_path, command):
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is True


@pytest.mark.parametrize(
    "command",
    [
        "echo .claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF cli.json compared'",
        "grep -n worklist.py --tick d778be9d abc12345 'PROOF cli.json compared'",
        "cat .claude/hooks/stop/worklist.py --update d778be9d abc12345 'PROOF cli.json compared'",
    ],
)
def test_a_command_that_only_carries_the_worklist_words_keeps_the_demand(tmp_path, command):
    cli_demand = demand(**CLI_DEMAND_ARGS)
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [command])) is False


@pytest.mark.parametrize(
    "command",
    [
        ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF cli.json compared'",
        "python3 .claude/hooks/stop/worklist.py --update d778be9d abc12345 'PROOF cli.json compared'",
        "cd x && python3 -u .claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF cli.json'",
    ],
)
def test_a_real_worklist_proof_note_still_discharges(tmp_path, command):
    cli_demand = demand(**CLI_DEMAND_ARGS)
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [command])) is True


def test_a_show_that_is_only_echoed_keeps_the_demand(tmp_path):
    echoed = transcript(tmp_path, ["echo git show HEAD~1:packages/www/public/search-index.json"])
    assert PF.proof_evidenced(demand(), echoed) is False
    real = transcript(tmp_path, ["git show HEAD~1:packages/www/public/search-index.json | wc -l"])
    assert PF.proof_evidenced(demand(), real) is True


# ---- review 26a8f273: a quoted separator is not a separator ------------------------------------------


@pytest.mark.parametrize(
    "command",
    [
        'echo ";" check:ci-search-index',
        "echo ';' check:ci-search-index",
        'echo "&&" check:ci-search-index',
        "echo '|' check:ci-search-index",
        "echo a\\; check:ci-search-index",
        "check:ci-search-index",
        'echo "unclosed ; check:ci-search-index',
    ],
)
def test_a_quoted_separator_or_a_bare_gate_id_keeps_the_demand(tmp_path, command):
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is False


def test_quoted_separators_stay_inside_their_word():
    assert PF.simple_commands("echo ';' x && npm run y | tail") == [
        ["echo", ";", "x"],
        ["npm", "run", "y"],
        ["tail"],
    ]
    assert PF.simple_commands('echo "a | b"; ls') == [["echo", "a | b"], ["ls"]]


def test_control_a_real_gate_run_after_a_quoted_separator_still_discharges(tmp_path):
    command = "echo ';' && npm run check:ci-search-index"
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is True


# ---- review 5344008e: a shell comment hides everything after it ----------------------------------------


@pytest.mark.parametrize(
    "command",
    [
        "true # ; npm run check:ci-search-index",
        "true # && npm run check:ci-search-index",
        "echo hi # npm run check:ci-search-index",
        "# npm run check:ci-search-index",
    ],
)
def test_a_comment_hiding_a_separator_or_holding_the_gate_keeps_the_demand(tmp_path, command):
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is False


def test_a_comment_ends_at_the_line_and_a_quoted_or_embedded_hash_is_no_comment(tmp_path):
    assert PF.simple_commands("true # ; x\nnpm run y") == [["true"], ["npm", "run", "y"]]
    assert PF.simple_commands("echo '#' ; ls") == [["echo", "#"], ["ls"]]
    assert PF.simple_commands("echo a#b ; ls") == [["echo", "a#b"], ["ls"]]
    # CONTROL: a real run on the next line, or after a quoted hash, still discharges.
    on_next_line = transcript(tmp_path, ["true # note\nnpm run check:ci-search-index"])
    assert PF.proof_evidenced(demand(), on_next_line) is True
    quoted = transcript(tmp_path, ["echo '#' && npm run check:ci-search-index"])
    assert PF.proof_evidenced(demand(), quoted) is True


# ---- reviews 8f1398eb.1, 26a8f273.2 and 26a8f273.3 ---------------------------------------------------


def test_an_escaped_space_before_a_hash_is_no_comment(tmp_path):
    assert PF.simple_commands("echo a\\ #b; ls") == [["echo", "a #b"], ["ls"]]
    escaped = transcript(tmp_path, ["echo a\\ #b; npm run check:ci-search-index"])
    assert PF.proof_evidenced(demand(), escaped) is True
    # CONTROL: a hash after an unescaped space still starts a comment.
    assert PF.simple_commands("echo a #b; ls") == [["echo", "a"]]


def test_a_newline_separates_commands_so_a_cd_line_does_not_hide_the_gate(tmp_path):
    command = "cd packages/www\nnpx tsx run.ts --only check:ci-search-index"
    assert PF.simple_commands(command)[1][0] == "npx"
    assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is True


def test_only_git_show_reads_a_scope_path(tmp_path):
    path = "packages/www/public/search-index.json"
    for command in (f"git grep show HEAD~1:{path}", f"git log show HEAD~1:{path}"):
        assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is False
    # Another tree or git dir is not this repository.
    for command in (
        f"git -C /tmp/other show HEAD~1:{path}",
        f"git --git-dir=/tmp/other/.git show HEAD~1:{path}",
    ):
        assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is False
    # CONTROL: git show, also behind this repository's -C and a -c override, still reads it.
    for command in (
        f"git show HEAD~1:{path}",
        f"git -C . show HEAD~1:{path}",
        f"git -c core.x=y show HEAD~1:{path}",
    ):
        assert PF.proof_evidenced(demand(), transcript(tmp_path, [command])) is True


def test_a_git_c_read_resolves_the_path_the_way_git_does(tmp_path, monkeypatch):
    root = tmp_path / "repo"
    (root / "packages/www/public").mkdir(parents=True)
    (root / "private/account/src").mkdir(parents=True)
    (root / "private/account/.git").write_text("gitdir: x\n")
    monkeypatch.setattr(PF, "_REPO_ROOT", str(root.resolve()))
    monkeypatch.chdir(root)
    path = "packages/www/public/search-index.json"

    def discharges(command, dem=None):
        return PF.proof_evidenced(dem or demand(), transcript(tmp_path, [command])) is True

    # A plain subdirectory: the path is relative to the repository root, unless it starts with ./ or ../.
    assert discharges(f"git -C packages/www show HEAD~1:{path}")
    assert not discharges("git -C packages/www show HEAD~1:public/search-index.json")
    assert discharges("git -C packages/www show HEAD~1:./public/search-index.json")
    assert discharges("git -C packages/www/public show HEAD~1:../public/search-index.json")
    assert not discharges("git -C packages/www show HEAD~1:../../x/search-index.json")
    # A submodule is its own repository: the path is relative to its root.
    sub = demand(scope="private/account/src/a.ts", instruction="Compare private/account/src/a.ts.")
    assert discharges("git -C private/account show HEAD~1:src/a.ts", sub)
    assert not discharges("git -C private/account show HEAD~1:private/account/src/a.ts", sub)
    assert not discharges("git -C private/account show HEAD~1:src/a.ts")
    # `../` that escapes the submodule resolves into no repository; one that stays inside it is read.
    assert not discharges(
        "git -C private/account show HEAD~1:../../packages/www/public/search-index.json"
    )
    assert not discharges(
        "git -C private/account/src show HEAD~1:../../../packages/www/public/search-index.json"
    )
    assert discharges("git -C private/account/src show HEAD~1:../src/a.ts", sub)


def test_stacked_git_c_options_resolve_each_against_the_one_before(tmp_path, monkeypatch):
    """Reviews da8835c5.2 and 63014a31.3: `-C packages -C www` is `-C packages/www`, never `www` against the hook's own directory, and a chain that leaves the repository or a submodule reads nothing."""
    root = tmp_path / "repo"
    (root / "packages/www/public").mkdir(parents=True)
    (root / "private/account/src").mkdir(parents=True)
    (root / "private/account/.git").write_text("gitdir: x\n")
    (root / "www").mkdir()
    monkeypatch.setattr(PF, "_REPO_ROOT", str(root.resolve()))
    monkeypatch.chdir(root)
    path = "packages/www/public/search-index.json"

    def discharges(command, dem=None):
        return PF.proof_evidenced(dem or demand(), transcript(tmp_path, [command])) is True

    assert discharges(f"git -C packages -C www show HEAD~1:{path}")
    assert discharges("git -C packages -C www show HEAD~1:./public/search-index.json")
    # CONTROL: the second `-C` alone, resolved against the process directory instead of the chain, is the other `www`.
    assert not discharges("git -C www show HEAD~1:./public/search-index.json")
    # A chain that climbs out of the repository is another tree.
    assert not discharges(f"git -C packages -C ../.. -C .. show HEAD~1:{path}")
    # A chain into a submodule reads the submodule's root, and `../` out of it reads nothing.
    sub = demand(scope="private/account/src/a.ts", instruction="Compare private/account/src/a.ts.")
    assert discharges("git -C private -C account show HEAD~1:src/a.ts", sub)
    assert not discharges("git -C private -C account show HEAD~1:../../packages/x", sub)


def test_a_git_show_of_a_root_level_file_with_the_scope_basename_keeps_the_demand(tmp_path):
    """`git show HEAD~1:cli.json` reads another file than the scope's (review b7a892fa.3); the full path still discharges."""
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    assert (
        PF.proof_evidenced(cli_demand, transcript(tmp_path, ["git show HEAD~1:cli.json"])) is False
    )
    full = transcript(tmp_path, ["git show HEAD~1:packages/cli/src/contract/cli.json | head"])
    assert PF.proof_evidenced(cli_demand, full) is True


def test_a_proof_note_naming_a_longer_file_name_or_path_keeps_the_demand(tmp_path):
    """`data.md` contains `a.md` but is another file (review b7a892fa.4); a note naming `a.md` as a word discharges."""
    a_demand = demand(scope="docs/a.md", instruction="Diff the page.")
    tick = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF %s compared'"
    assert PF.proof_evidenced(a_demand, transcript(tmp_path, [tick % "data.md"])) is False
    assert PF.proof_evidenced(a_demand, transcript(tmp_path, [tick % "docs/data.md"])) is False
    assert PF.proof_evidenced(a_demand, transcript(tmp_path, [tick % "a.md"])) is True
    assert PF.proof_evidenced(a_demand, transcript(tmp_path, [tick % "docs/a.md,"])) is True


def test_a_shape_cluster_diff_on_an_instruction_path_outside_the_scope_keeps_the_demand(tmp_path):
    """The diff discharges over the demand's scope only (review b7a892fa.5); the instruction's paths widen the git show and note routes."""
    d = demand(scope="docs/a.md", instruction="Compare packages/other/x.json before and after.")
    diff = ".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 %s"
    assert PF.proof_evidenced(d, transcript(tmp_path, [diff % "packages/other/x.json"])) is False
    assert PF.proof_evidenced(d, transcript(tmp_path, [diff % "docs/a.md"])) is True
    read = transcript(tmp_path, ["git show HEAD~1:packages/other/x.json | head"])
    assert PF.proof_evidenced(d, read) is True

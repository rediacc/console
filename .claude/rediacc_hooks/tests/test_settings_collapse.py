"""THE COLLAPSE: one hook command per (event, matcher) pattern, and the proof it decides what 30 commands decided.

`.claude/settings.json` names ONE command per pattern. The commands it used to name live in `lifecycle.PATTERNS`, so two things have to be true and neither is visible to any other test in this tree.

CLAUSE 1 IS THE COUNT, and on its own it is worthless. A settings file with eleven entries that run nothing at all satisfies it perfectly, which is why the box that asked for this collapse wrote the second clause down in the same breath.

CLAUSE 2 IS THE VERDICT SET. A stratified sample of the payloads the guard corpus recovers, one per guard per verdict its suite asserts, is driven twice: once through the members as SEPARATE commands, the way the harness ran them before the collapse (answered in this process since agent/plans/PLAN-ciquick-cpu.md W19, see `member_inprocess`), and once through `.claude/hooks/chain-head.sh`, the single command that replaced them, as a real process. The comparison is on the whole observable contract -- exit code, stdout and stderr, byte for byte -- rather than
on a refused/allowed bit, because "blocked, here is the correct command" and "blocked, good luck" are the same bit and a different answer.

WHAT MAKES THE GREEN MEAN SOMETHING. A differential between two runs of the same table would pass with every member deleted from both sides, so the controls delete a member from ONE side and require the comparison to go red. One member, `why-on-edit.py`, is not reachable from the harvested corpus at all: its refusal needs a `tool_name` of Write and a `file_path`, and the suite's
`edit_json` builder emits neither. That is a gap in the corpus rather than in the collapse, and it is closed here with a payload built for it, because a control that plants nothing proves nothing.
"""

import atexit
import contextlib
import functools
import json
import os
import shutil
import subprocess
import sys
import tempfile
from typing import Any

import pytest

from rediacc_hooks import dispatch, guards, lifecycle
from rediacc_hooks.guards import _harness
from rediacc_hooks.tests import guardcorpus

ROOT = guardcorpus.repo_root()
HEAD_SCRIPT = ROOT / lifecycle.HEAD_SCRIPT

# The patterns whose members are pure verdicts on a payload, so the whole corpus can be driven through them without touching the network, the PR or the worklist. The other eight are pinned structurally by `test_the_table_is_what_settings_json_runs` and are not executed here; `post-bash` cancels CI runs and rewrites a PR body, and the lifecycle patterns write the session's own
# state.
DRIVEN = ("pre-bash", "pre-edit", "pre-ask")

# The settings file under test: the live one, unless a proposed one is named through the shared seam.
settings_path = lifecycle.settings_path


def per_pattern(doc):
    """`{(event, matcher): [entry, ...]}`, with the harness's own `type` key dropped."""
    out: dict[Any, Any] = {}
    for event, blocks in (doc.get("hooks") or {}).items():
        for block in blocks or []:
            key = (event, block.get("matcher"))
            for hook in block.get("hooks") or []:
                out.setdefault(key, []).append({k: v for k, v in hook.items() if k != "type"})
    return out


def table_per_pattern():
    return {
        (p["event"], p["matcher"]): lifecycle.flat_commands(key)
        for key, p in lifecycle.PATTERNS.items()
    }


def make_stub_dir():
    """A directory holding the two commands whose answer is the network's, each made deterministic.

    ROOT CAUSE OF THE FLAKE (2026-10-07, `test_verdict_set_is_unchanged[pre-bash-02]`). The differential decides every payload twice, and `gh pr ready` reaches `block_premature_ready`, which reads CI Complete from GitHub LIVE. The two reads were seconds apart, so one side could get "got: ABSENT" and the other "got: verification failed", and the test measured GitHub's mood rather than the collapse. Every guard with a `gh` call (`block_admin_merge`, `block_second_open_pr`, `block_second_branch` and `commit_policy` through it, `block_premature_ready`) has the same exposure, and `warn_remote_drift` runs `git fetch origin`, which both reaches the network and MOVES the remote-tracking refs between the two runs.

    BOTH SIDES GET THE SAME ANSWER, one fixed failure, which every one of those callers already handles (the guards fail closed on it). `gh` exits 1 with an HTTP 502; `git fetch` exits 1 and every other git verb is handed to the real git, because the guards read local state with it and a stub that answered those would change the verdicts rather than fix them. The comparison itself is untouched.
    """
    stub = tempfile.mkdtemp(prefix="collapse-stubs-")
    atexit.register(shutil.rmtree, stub, ignore_errors=True)
    real_git = shutil.which("git") or "git"
    scripts = {
        "gh": "#!/bin/sh\necho 'HTTP 502: stubbed gh (hermetic differential)' >&2\nexit 1\n",
        # The verb is found past git's global options, because block_unverified_push spells it `git -C <root> fetch`.
        "git": (
            "#!/bin/sh\n"
            'verb() { while [ $# -gt 0 ]; do case "$1" in -C|-c|--git-dir|--work-tree) shift 2 ;; -*) shift ;; *) echo "$1"; return ;; esac; done; }\n'
            '[ "$(verb "$@")" = fetch ] && { echo "stubbed git fetch" >&2; exit 1; }\n'
            'exec %s "$@"\n'
        )
        % json.dumps(real_git),
    }
    for name, body in scripts.items():
        path = os.path.join(stub, name)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(body)
        os.chmod(path, 0o700)
    return stub


STUB_DIR = make_stub_dir()


def with_stubs(env):
    """`env` with the deterministic `gh` and `git fetch` ahead of everything else on its PATH."""
    env["PATH"] = STUB_DIR + os.pathsep + env.get("PATH", "")
    return env


def refresh_index(env):
    """Fill the stat data of the private index `env` names, so a guard's `git diff` against it answers in milliseconds.

    An index fresh from `git read-tree` holds no stat data, and the first `git diff` on it hashes every tracked file: 4.8 s at load 20 on 2026-12-23. On a busier machine it can pass `hookio.CHILD_TIMEOUT_S`, where the guard reads "git could not answer" and stays silent. Exit 1 only says that some path really differs from the index, which another session's edits in this checkout do.
    """
    done = subprocess.run(
        ["git", "-C", str(ROOT), "update-index", "-q", "--refresh"],
        check=False,
        capture_output=True,
        text=True,
        env=env,
        timeout=240,
    )
    assert done.returncode in {0, 1}, "git update-index --refresh: %s" % done.stderr


def make_clean_index():
    """A private git index holding exactly HEAD, so no staged path can differ from the work tree.

    ROOT CAUSE OF THE FLAKE (2026-10-09, `test_verdict_set_is_unchanged[pre-bash-09]`, payload `check@1984`, a `git commit` with no pathspec). `warn_stale_index` reads the LIVE index (`git diff --cached` against `git diff`) and prints a STALE INDEX warning when a path is staged and then edited. The differential runs each payload twice, a moment apart, so a session staging and editing a file in the checkout between the two runs made one side warn and the other not. The collapsed runner and the members both emit that warning under a stale index (proved by `test_stale_index_is_pinned_out_of_the_verdict_env`, which runs each against one); the comparison was reading the operator's index, not the collapse.

    `GIT_INDEX_FILE` pins both sides to a throwaway index. Work-tree edits cannot show up as staged-and-edited against it, and every other guard that reads the index sees the same deterministic HEAD state.

    COVERAGE LOST ON PURPOSE: with the index pinned to HEAD, no differential case can see a guard whose verdict depends on STAGED content. Those guards are driven by their own fixtures (`test_hooks_fixtures.py`, which builds the staged state it needs), and `test_the_clean_index_is_exactly_head` pins that this index really is HEAD, so the loss cannot widen quietly.

    Called lazily through `clean_index()`, never at import: a checkout with no HEAD commit fails the tests that need the index, not the collection of the whole module.
    """
    holder = tempfile.mkdtemp(prefix="collapse-index-")
    atexit.register(shutil.rmtree, holder, ignore_errors=True)
    index = os.path.join(holder, "index")
    env = {k: v for k, v in os.environ.items() if k != "GIT_INDEX_FILE"}
    env["GIT_INDEX_FILE"] = index
    subprocess.run(
        ["git", "-C", str(ROOT), "read-tree", "HEAD"],
        check=True,
        capture_output=True,
        env=env,
        timeout=60,
    )
    refresh_index(env)
    return index


@functools.cache
def clean_index():
    """The one private HEAD-only index of this run, built on first use."""
    return make_clean_index()


def hook_env():
    env = dict(os.environ)
    env["CLAUDE_PROJECT_DIR"] = str(ROOT)
    env["GIT_INDEX_FILE"] = clean_index()
    # SAME DEADLINE ON BOTH SIDES. The separate side answers each guard in process through `dispatch.run_one`, which has no per-guard budget, while the collapsed side runs the real dispatcher, which cuts a guard off at GUARD_BUDGET_S (20 s). Under load `block_push_with_unrecorded_reviews` passed 20 s, so the separate side refused (rc 2) and the collapsed side reported HOOK GUARD TIMED OUT (rc 1): a timing difference, not a verdict difference (2026-12-20, pre-bash-01, #546d8312). The budget itself is tested in the dispatch suite; here it is lifted so only verdicts are compared.
    env[dispatch.BUDGET_ENV] = "600"
    return with_stubs(env)


def member_inprocess(member, payload, env):
    """`(rc, stdout, stderr)` of one member answered in this process, or None when it has to run as the command it is.

    IN PROCESS (agent/plans/PLAN-ciquick-cpu.md W19), for the two member kinds that are nearly every call: a `dispatch.py --chain <c>` member runs through `_harness.run_chain_inprocess` (each guard through `dispatch.run_one`, with the case's environment swapped in), and a head `--check <tool>` member whose tool IS on the member's PATH is the silent exit 0 `chain-head.sh` gives it. Everything else, why-on-edit.py and a check whose tool is missing (the controls' PATH farms), stays a real command. The real `chain-head.sh` side still runs as a process on the stratified sample, so both shortcuts are compared against the thing they stand for on every guard and verdict.
    """
    command = member["command"]
    chain = (
        command.rsplit(" --chain ", 1)[1]
        if '/rediacc_hooks/dispatch.py" --chain ' in command
        else None
    )
    if chain is not None:
        return _harness.run_chain_inprocess(
            chain, payload, env=env, timeout=member.get("timeout", lifecycle.DEFAULT_TIMEOUT)
        )
    for tool in lifecycle.head_checks():
        if command.endswith("--check " + tool) and shutil.which(tool, path=env.get("PATH", "")):
            return 0, "", ""
    return None


def run_separately(members, payload, env):
    """The members as the harness ran them before the collapse: one command each.

    Exit 2 is the blocking refusal and stops the block; any other non-zero is surfaced and the block continues. The same rule `lifecycle.run_pattern` implements, written out a second time here on purpose, because a differential whose two sides share the code under test measures nothing.
    """
    out, err, failed = [], [], False
    for member in members:
        answered = member_inprocess(member, payload, env)
        if answered is None:
            proc = subprocess.run(
                ["bash", "-c", member["command"]],
                input=payload,
                capture_output=True,
                text=True,
                check=False,
                env=env,
                timeout=member.get("timeout", lifecycle.DEFAULT_TIMEOUT),
            )
            answered = (proc.returncode, proc.stdout, proc.stderr)
        rc, one_out, one_err = answered
        out.append(one_out)
        err.append(one_err)
        if rc == 2:
            return 2, lifecycle.merge_stdout(out), "".join(err)
        if rc != 0:
            failed = True
    return (1 if failed else 0), lifecycle.merge_stdout(out), "".join(err)


def run_collapsed(key, payload, env):
    """The one command `.claude/settings.json` registers for this pattern."""
    proc = subprocess.run(
        ["bash", str(HEAD_SCRIPT), key],
        input=payload,
        capture_output=True,
        text=True,
        check=False,
        env=env,
        timeout=lifecycle.entry_timeout(key),
    )
    return proc.returncode, proc.stdout, proc.stderr


def live_head():
    """The checkout's HEAD commit, which the push guard keys its verdict on (`HEAD^{tree}`) and the pinned index does not hold still."""
    return subprocess.run(
        ["git", "-C", str(ROOT), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    ).stdout.strip()


PAIR_ATTEMPTS = 3


def run_pair(members, chain, payload, env):
    """`(separate, collapsed)` verdicts for one payload, taken against ONE HEAD.

    ROOT CAUSE OF THE LOAD FLAKE (2026-10-20, `test_verdict_set_is_unchanged[pre-bash-11]`, payload `check@1445`, a `git push`). `block_unverified_push` names `HEAD^{tree}` in its refusal, and `GIT_INDEX_FILE` does not pin HEAD. A chunk takes minutes under load (448 s alone), so another session committing in the shared checkout between the separate pass and the collapsed pass made the two refusals name different trees. Both sides were right about the HEAD each saw. A pair that straddled a HEAD move compares two different worlds, so it is re-taken; the comparison itself is unchanged, and a pair that still differs with HEAD held still is reported.
    """
    for _ in range(PAIR_ATTEMPTS):
        before = live_head()
        old = run_separately(members, payload, env)
        new = run_collapsed(chain, payload, env)
        if live_head() == before:
            return old, new
    # Every attempt straddled a HEAD move, so no pair compares one world; that is reported as what it is, never as a verdict mismatch.
    pytest.fail(
        f"HEAD moved during each of {PAIR_ATTEMPTS} attempts; the separate and collapsed verdicts were never taken against one HEAD"
    )


def routed_cases():
    """`[(chain, guard, payload, label, rc)]`: every harvested case of a driven pattern.

    A payload is routed by the chain of the guard whose case it came from, because that is the pattern the harness would have handed it to.
    """
    cases, _ = guardcorpus.harvest_cases()
    live = set(guards.stems())
    routed = []
    for guard, payload, label, rc in cases:
        if guard.startswith("guards/"):
            stem = guard[len("guards/") : -len(".py")]
            # A RETIRED GUARD's recorded cases name a module that no longer exists, so nothing says which chain they belonged to. The frozen suite keeps them (it is a recording, not a list of live guards); the first retirement was `block_shell_background_waiter`, removed with cross-session messaging on 2026-09-24.
            if stem not in live:
                continue
            chain = guards.load(stem).CHAIN
        else:
            chain = guard.split("/")[0]
        if chain in DRIVEN:
            routed.append((chain, guard, payload, label, rc))
    return routed


def by_chain(rows):
    """`{chain: {payload: label}}`, deduplicated by payload. Duplicates collapse: the chain runs every member regardless of which guard a case was written for, so the same bytes twice is the same comparison twice."""
    out: dict[str, dict[str, str]] = {}
    for chain, _guard, payload, label, _rc in rows:
        out.setdefault(chain, {}).setdefault(payload, label)
    return out


ROUTED = routed_cases()
# The whole pool: the controls fish their plants out of it, and the in-process old side makes that cheap.
CORPUS = by_chain(ROUTED)


def sampled_rows(rows):
    """`rows` cut to `guardcorpus.stratified_sample`'s one per `(guard, rc)`, in the same `(chain, guard, payload, label, rc)` shape."""
    picked = guardcorpus.stratified_sample(
        [(guard, payload, label, rc, chain) for chain, guard, payload, label, rc in rows]
    )
    return [(chain, guard, payload, label, rc) for guard, payload, label, rc, chain in picked]


# THE STRATIFIED SAMPLE (agent/plans/PLAN-ciquick-cpu.md W19): one payload per guard per verdict its suite asserts, the set the real `chain-head.sh` side runs on. Every payload of the pool cost two runs of the chain as processes (910 s of check:ci-pytest in one module); the sample keeps every guard and every verdict in front of the real collapsed command at a fraction of that, and `test_the_sample_covers_every_guard_and_verdict` proves no stratum fell out.
SAMPLE = by_chain(sampled_rows(ROUTED))


def without(tool, tmp_path):
    """A PATH holding everything the current one does, minus one tool.

    A SYMLINK FARM RATHER THAN A STUB, because `command -v` is what both toolchain checks ask and a stub named `jq` would answer it. Everything else stays reachable so the members behave as they normally do; both sides of the comparison get the same farm, so whatever a missing tool changes cancels and only the refusal remains.
    """
    farm = tmp_path / ("path-without-" + tool)
    farm.mkdir(parents=True, exist_ok=True)
    for directory in os.environ.get("PATH", "").split(os.pathsep):
        # `/mnt/...` is a WSL developer's Windows drive mount behind 9p: thousands of names that no member resolves and that cost a listing tens of seconds per call. Skipped before the isdir() probe, itself a 9p round trip.
        if not directory or directory.startswith("/mnt/") or not os.path.isdir(directory):
            continue
        for name in os.listdir(directory):
            if name == tool or (farm / name).exists():
                continue
            with contextlib.suppress(OSError):
                (farm / name).symlink_to(os.path.join(directory, name))
    env = hook_env()
    env["PATH"] = str(farm)
    return with_stubs(env)


def plan_duplicate_payload(tmp_path):
    """A Write of a new plan whose slug is a superset of an existing one: why-on-edit's refusal.

    Built against a throwaway root rather than the repository's own `agent/`, so the case does not depend on which plans happen to exist today.
    """
    (tmp_path / "agent").mkdir(parents=True, exist_ok=True)
    (tmp_path / "agent" / "PLAN-collapse-control.md").write_text("x", encoding="utf-8")
    target = tmp_path / "agent" / "PLAN-collapse-control-duplicate.md"
    return json.dumps(
        {
            "tool_name": "Write",
            "tool_input": {"file_path": str(target), "content": "x"},
            "session_id": "settings-collapse-control",
        }
    )


def member_plant(member, prefix, pool, env, tmp_path):
    """`(payload, env)` on which this member, and no member ahead of it, refuses.

    THE PREFIX MATTERS AND COST A ROUND OF THIS TEST. `block-pathspecless-git-commit.sh` ran last in the pre-bash pattern, behind the dispatcher, and the first corpus payload it refused was also refused by the dispatcher ahead of it. The chain stops at the first refusal, so deleting the last member changed nothing and the control reported it as unread. A plant has to be an input
    the members AHEAD of it ALLOW. W7 P6 ported that member into the dispatcher, so the pre-bash pattern has one member again and the lesson now applies to post-bash, whose three members sit in a row.
    """
    command = member["command"]
    for tool in lifecycle.head_checks():
        # The head's two checks are one script with two modes since 2026-09-21, so the plant is keyed on the MODE rather than on a filename. Both modes name the same file, and a plant keyed on that would hand the jq farm to the python3 check.
        if command.endswith("--check " + tool):
            return min(pool), without(tool, tmp_path)
    if "why-on-edit.py" in command:
        control_env = hook_env()
        control_env["CLAUDE_PROJECT_DIR"] = str(tmp_path)
        return plan_duplicate_payload(tmp_path), control_env
    # Everything else is a verdict on a payload, so the corpus holds one. The first that this member refuses and every member ahead of it allows is taken, which keeps the plant deterministic.
    for payload in pool:
        rc, _, _ = run_separately([member], payload, env)
        if rc == 0:
            continue
        ahead, _, _ = run_separately(prefix, payload, env)
        if ahead == 0:
            return payload, env
    return None


# --------------------------------------------------------------------------- Clause 1: the shape ---------------------------------------------------------------------------


def test_the_table_is_what_settings_json_runs():
    """Every pattern's flattened members are exactly the commands the settings file declares.

    This is what lets every other reader of the wiring -- the resolvable gate, the wiring test, the guard-position test -- keep seeing 30 commands after the file was cut to 11. It is also what makes the differential below durable: the old side is the table, and the table is pinned here against the file.
    """
    doc = json.loads(settings_path().read_text(encoding="utf-8"))
    live, table = per_pattern(doc), table_per_pattern()
    assert set(live) == set(table), (
        "the settings file and lifecycle.PATTERNS disagree about which (event, matcher) patterns "
        "exist: only in the file %s, only in the table %s"
        % (sorted(map(str, set(live) - set(table))), sorted(map(str, set(table) - set(live))))
    )
    wrong = []
    for key in sorted(live, key=str):
        want = table[key]
        got = live[key]
        if len(got) == 1 and lifecycle.routed_key(got[0]["command"]):
            got = lifecycle.expand(got[0]["command"])
        if got != want:
            wrong.append("%s\n  settings: %s\n  table:    %s" % (key, got, want))
    assert not wrong, (
        "a member is in one record and not the other, which is a hook that either stopped "
        "running or started:\n" + "\n".join(wrong)
    )


def test_one_entry_per_pattern():
    """Clause 1 of the box: the entry count equals the number of distinct patterns.

    Worthless alone, and stated as such in the module docstring. It is here because the count is what the collapse was asked for, and because an entry that quietly came back is a fork paid on every tool call.
    """
    doc = json.loads(settings_path().read_text(encoding="utf-8"))
    live = per_pattern(doc)
    fat = {str(k): len(v) for k, v in live.items() if len(v) != 1}
    assert not fat, "these patterns still register more than one command: %s" % fat
    assert len(live) == len(lifecycle.PATTERNS), (
        "%d pattern(s) in the settings file against %d in the table"
        % (len(live), len(lifecycle.PATTERNS))
    )


@pytest.mark.parametrize("tool", lifecycle.head_checks())
def test_the_head_script_runs_the_declared_check(tool, tmp_path):
    """`chain-head.sh` really refuses when a tool `lifecycle.HEAD` declares is missing.

    The head is bash and the table is Python, so nothing but this compares them, and since the two checks were inlined on 2026-09-21 their absence is a missing LINE rather than a missing file: the head still exists, still leads every guarded chain, and would still be reported as resolving by `check_hooks_resolvable`. Driven rather than read, because a head that grepped right and
    decided nothing is the shape this whole tree exists to refuse.
    """
    payload = min(CORPUS["pre-bash"])
    rc, _out, err = run_collapsed("pre-bash", payload, without(tool, tmp_path))
    assert rc == 2, "the head allowed a Bash payload with %s missing from PATH (rc %s)" % (tool, rc)
    assert "BLOCKED: %s is not installed" % tool in err, (
        "the head refused with %s missing but said something else: %r" % (tool, err[:400])
    )


def test_every_head_pattern_leads_with_the_toolchain_checks():
    """A pattern marked `head` starts with the jq check then the python3 check, and no other does.

    Position is the whole contract of both checks, and the collapse moved that position out of the settings file and into this table. `.claude/hooks/chain-head.sh` states it in its own header; `check_hooks_resolvable.first_guard_verdicts` states it for the gate.
    """
    want = ["--check " + tool for tool in lifecycle.head_checks()]
    for key, pattern in lifecycle.PATTERNS.items():
        flat = [m["command"] for m in lifecycle.flat_commands(key)]
        lead = [c for c in flat[: len(want)] if "--check " in c]
        if pattern["head"]:
            assert [c.rsplit('" ', 1)[-1] for c in lead] == want, (
                "%s is a head pattern but does not lead with both checks in order: %s"
                % (key, flat[: len(want)])
            )
        else:
            assert not lead, "%s is not a head pattern but names a toolchain check: %s" % (
                key,
                flat[: len(want)],
            )


# --------------------------------------------------------------------------- Clause 2: the verdict set ---------------------------------------------------------------------------


def test_the_network_commands_are_stubbed_for_both_sides():
    """CONTROL for the hermetic differential: under the env both sides run in, `gh` fails and `git fetch` fails, whatever the real ones would say, and other git verbs still work."""
    env = hook_env()
    for command, want_rc in (
        ("gh pr list", 1),
        ("git fetch --quiet origin", 1),
        ("git -C . fetch --quiet origin", 1),
        ("git rev-parse --git-dir", 0),
    ):
        proc = subprocess.run(
            ["bash", "-c", command],
            capture_output=True,
            text=True,
            check=False,
            env=env,
            cwd=ROOT,
            timeout=30,
        )
        assert proc.returncode == want_rc, (command, proc.returncode, proc.stderr)
    gh = subprocess.run(
        ["bash", "-c", "gh api x"], capture_output=True, text=True, check=False, env=env, timeout=30
    )
    assert "HTTP 502" in gh.stderr


def stale_index_file(tmp_path):
    """A private index in which README.md is staged AND differs from the work tree: the STALE INDEX condition, built without touching the live index."""
    index = str(tmp_path / "dirty-index")
    env = {k: v for k, v in os.environ.items() if k != "GIT_INDEX_FILE"}
    env["GIT_INDEX_FILE"] = index
    target = "README.md" if (ROOT / "README.md").exists() else "CLAUDE.md"

    def git(*args, stdin=None):
        return subprocess.run(
            ["git", "-C", str(ROOT), *args],
            input=stdin,
            check=True,
            capture_output=True,
            text=True,
            env=env,
            timeout=60,
        ).stdout.strip()

    git("read-tree", "HEAD")
    refresh_index(env)
    blob = git(
        "hash-object", "-w", "--stdin", stdin="a version that is neither HEAD nor the disk\n"
    )
    git("update-index", "--cacheinfo", "100644,%s,%s" % (blob, target))
    return index, target


def linked_identity_env():
    """A commit identity GitHub links, as the four git variables: the first address in the allowed set the author guard itself reads.

    WHY A TEST ABOUT THE INDEX CARRIES AN IDENTITY. `git commit -m x` reaches `warn_stale_index` only after `block_unlinked_commit_author` lets it through, and that guard resolves the author from the HOST: the developer's global config holds a linked address, GitHub's runner holds none, and there the chain stopped at `git cannot resolve an author identity` before any index was read (run 38389205702). The identity is the test's, so the control below is about the index on every host.
    """
    allowed = json.loads((ROOT / ".ci" / "config" / "commit-identity.json").read_text("utf-8"))
    email = allowed["identities"][0]["emails"][0]
    return {
        "GIT_AUTHOR_NAME": "fixture",
        "GIT_AUTHOR_EMAIL": email,
        "GIT_COMMITTER_NAME": "fixture",
        "GIT_COMMITTER_EMAIL": email,
    }


def test_run_pair_fails_by_name_when_head_moves_on_every_attempt(monkeypatch):
    heads = iter(str(i) for i in range(2 * PAIR_ATTEMPTS))
    monkeypatch.setattr(sys.modules[__name__], "live_head", lambda: next(heads))
    monkeypatch.setattr(sys.modules[__name__], "run_separately", lambda *_: (0, "", ""))
    monkeypatch.setattr(sys.modules[__name__], "run_collapsed", lambda *_: (0, "", ""))
    with pytest.raises(pytest.fail.Exception, match="HEAD moved during each of"):
        run_pair([], "chain", "payload", {})


def test_run_pair_returns_the_pair_taken_against_one_head(monkeypatch):
    heads = iter(["a", "b", "c", "c"])
    calls = iter(range(10))
    monkeypatch.setattr(sys.modules[__name__], "live_head", lambda: next(heads))
    monkeypatch.setattr(sys.modules[__name__], "run_separately", lambda *_: ("sep", next(calls)))
    monkeypatch.setattr(sys.modules[__name__], "run_collapsed", lambda *_: ("col", next(calls)))
    assert run_pair([], "chain", "payload", {}) == (("sep", 2), ("col", 3))


def test_stale_index_is_pinned_out_of_the_verdict_env(tmp_path, monkeypatch):
    """Regression for the 2026-10-09 flake: the verdict env must not read the ambient index.

    CONTROL: with a stale index in the ambient env, the collapsed runner AND the members run one by one both print the STALE INDEX warning, so the collapse is not what drops it. The hermetic env must then show no warning on either side and agree across the two.
    """
    index, target = stale_index_file(tmp_path)
    payload = json.dumps(
        {"tool_name": "Bash", "tool_input": {"command": "git commit -m x"}, "session_id": "idx"}
    )
    monkeypatch.setenv("GIT_INDEX_FILE", index)
    for name, value in linked_identity_env().items():
        monkeypatch.setenv(name, value)
    ambient = with_stubs({**os.environ, "CLAUDE_PROJECT_DIR": str(ROOT)})
    _, _, err = run_collapsed("pre-bash", payload, ambient)
    assert "STALE INDEX" in err, "the control did not build a stale index"
    assert target in err
    members = lifecycle.flat_commands("pre-bash")
    _, _, member_err = run_separately(members, payload, ambient)
    assert "STALE INDEX" in member_err, "the members do not warn under a stale index"
    assert target in member_err
    env = hook_env()
    assert env["GIT_INDEX_FILE"] == clean_index()
    old = run_separately(members, payload, env)
    new = run_collapsed("pre-bash", payload, env)
    assert "STALE INDEX" not in old[2] + new[2]
    assert old == new


def stat_dirty_paths(index):
    """The paths `index` holds no current stat data for (plumbing: `git diff-files` never refreshes, so each one is a file the next `git diff` has to hash)."""
    out = subprocess.run(
        ["git", "-C", str(ROOT), "diff-files", "--name-only"],
        check=True,
        capture_output=True,
        text=True,
        env={**os.environ, "GIT_INDEX_FILE": index},
        timeout=60,
    ).stdout
    return set(out.split())


def really_edited_paths():
    """The tracked paths whose content differs from HEAD in the work tree, which no index refresh can clear: other sessions' edits in a shared checkout."""
    out = subprocess.run(
        ["git", "-C", str(ROOT), "diff", "--name-only", "HEAD"],
        check=True,
        capture_output=True,
        text=True,
        env={k: v for k, v in os.environ.items() if k != "GIT_INDEX_FILE"},
        timeout=60,
    ).stdout
    return set(out.split())


def test_the_private_indexes_carry_stat_data(tmp_path):
    """Regression for the control that failed once in the full run of 2026-12-23 and passed alone: a guard's `git diff` gets 15 s (`hookio.CHILD_TIMEOUT_S`), an index fresh from `git read-tree` makes it hash the whole checkout (4.8 s at load 20), and past the deadline `warn_stale_index` stays silent, which reads as "the control did not build a stale index" (reproduced with a 1 s deadline)."""
    index, target = stale_index_file(tmp_path)
    assert stat_dirty_paths(index) - really_edited_paths() == {target}
    # Built here, not `clean_index()`: that one is as old as its first use, and another session may have moved HEAD since.
    assert stat_dirty_paths(make_clean_index()) - really_edited_paths() == set()


def test_the_clean_index_is_exactly_head():
    """The pinned index holds HEAD's tree and nothing else, so the verdict env hides staged edits and never invents any."""
    env = {k: v for k, v in os.environ.items() if k != "GIT_INDEX_FILE"}
    env["GIT_INDEX_FILE"] = clean_index()

    def git(*args):
        return subprocess.run(
            ["git", "-C", str(ROOT), *args],
            check=True,
            capture_output=True,
            text=True,
            env=env,
            timeout=60,
        ).stdout.strip()

    assert git("write-tree") == git("rev-parse", "HEAD^{tree}")


def test_the_clean_index_is_built_lazily(tmp_path, monkeypatch):
    """Regression: a missing HEAD must fail the tests that need the index, not the import of this module."""
    assert "CLEAN_INDEX" not in globals(), "the index is built at import again"
    monkeypatch.setattr(sys.modules[__name__], "ROOT", tmp_path)
    clean_index.cache_clear()
    try:
        with pytest.raises(subprocess.CalledProcessError):
            clean_index()
    finally:
        clean_index.cache_clear()


def test_the_corpus_is_large_enough_to_mean_something():
    """A differential over four payloads would agree for reasons that have nothing to do with the collapse."""
    sizes = {chain: len(CORPUS.get(chain, {})) for chain in DRIVEN}
    assert min(sizes.values()) > 0, "a driven pattern recovered no payloads at all: %s" % sizes
    assert sum(sizes.values()) >= 300, "the corpus recovered only %s payload(s)" % sum(
        sizes.values()
    )


# PAYLOADS PER ITEM (agent/plans/PLAN-prepush-full-cpu.md PF13, 2026-10-05). `test_verdict_set_is_unchanged[pre-bash]` was ONE item of 311 payloads, 203.5 s in the 2026-10-05 junit and the longest single item in check:ci-pytest: no worker count splits one item. Each payload costs about 0.65 s (two runs of the chain), so 20 per item keeps every item near 13 s uncontended (23 s was measured for a 24-payload chunk on a loaded host) and lets the chunks spread across workers. A granularity, not a worker count: the number of chunks follows the corpus, and `test_the_verdict_chunks_partition_the_corpus` proves every payload is in exactly one.
VERDICT_CHUNK = 20


def verdict_chunks(chain):
    """The `(payload, label)` slices of the stratified SAMPLE `test_verdict_set_is_unchanged` runs for `chain`, in sorted order. At least one, so an empty chain still reaches the test and fails there."""
    items = sorted(SAMPLE.get(chain, {}).items())
    return [items[i : i + VERDICT_CHUNK] for i in range(0, len(items), VERDICT_CHUNK)] or [[]]


def test_the_verdict_chunks_partition_the_sample():
    """CONTROL for the split: the chunks together are the whole sample, each payload once, so splitting the item dropped nothing."""
    for chain in DRIVEN:
        flat = [item for chunk in verdict_chunks(chain) for item in chunk]
        assert flat == sorted(SAMPLE[chain].items()), chain
        assert all(len(chunk) <= VERDICT_CHUNK for chunk in verdict_chunks(chain))


def test_the_sample_covers_every_guard_and_verdict():
    """The sample is a cut of the pool and drops no stratum: every `(guard, rc)` pair a driven pattern's cases assert has a payload in SAMPLE that its own guard's cases carry with that rc, and no payload outside the pool."""
    sampled = {payload for chain in DRIVEN for payload in SAMPLE.get(chain, {})}
    strata: dict[tuple[str, str, int], set[str]] = {}
    for chain, guard, payload, _label, rc in ROUTED:
        strata.setdefault((chain, guard, rc), set()).add(payload)
    missing = sorted(
        "%s %s rc=%s" % key for key, payloads in strata.items() if not payloads & sampled
    )
    assert not missing, "the sample lost %d stratum/strata: %s" % (len(missing), missing[:10])
    pool = {payload for chain in DRIVEN for payload in CORPUS.get(chain, {})}
    assert sampled <= pool, "the sample holds payloads the pool does not"
    assert len(strata) >= 50, (
        "only %d (guard, verdict) strata; the corpus is not being routed" % len(strata)
    )


def test_the_sample_control_a_dropped_stratum_is_reported():
    """CONTROL. `stratified_sample` keeps one row per (guard, rc) and the coverage check above would see one missing: dropping a stratum's rows from the input drops it from the output."""
    rows = [
        ("g/a.py", "p2", "l", "0"),
        ("g/a.py", "p1", "l", "0"),
        ("g/a.py", "p3", "l", "2"),
        ("g/b.py", "p4", "l", "2"),
    ]
    assert guardcorpus.stratified_sample(rows) == [
        ("g/a.py", "p1", "l", "0"),
        ("g/a.py", "p3", "l", "2"),
        ("g/b.py", "p4", "l", "2"),
    ]
    assert ("g/b.py", "2") not in {(r[0], r[3]) for r in guardcorpus.stratified_sample(rows[:3])}


@pytest.mark.parametrize(
    ("chain", "chunk"),
    [
        pytest.param(chain, i, id="%s-%02d" % (chain, i))
        for chain in DRIVEN
        for i in range(len(verdict_chunks(chain)))
    ],
)
def test_verdict_set_is_unchanged(chain, chunk):
    """The stratified sample, through the members separately and through the one collapsed command (one chunk of the chain's sample per item)."""
    env = hook_env()
    members = lifecycle.flat_commands(chain)
    wrong = []
    pool = dict(verdict_chunks(chain)[chunk])
    for payload, label in sorted(pool.items()):
        old, new = run_pair(members, chain, payload, env)
        if old != new:
            wrong.append("%s %s\n  separate: %r\n  collapsed: %r" % (chain, label, old, new))
    assert not wrong, "%d of %d payload(s) decided differently:\n%s" % (
        len(wrong),
        len(pool),
        "\n".join(wrong[:5]),
    )


@pytest.mark.parametrize("chain", DRIVEN)
def test_dropping_a_member_turns_the_differential_red(chain, tmp_path):
    """The control. Every member is deleted in turn, on a payload that member DECIDES.

    A DIFFERENTIAL BETWEEN TWO RUNS OF ONE TABLE IS VACUOUS, and this is what stops it being that: each member is handed an input it refuses, and the comparison must then notice its absence. A member with no such input is reported as blind rather than skipped, because a control that plants nothing proves nothing.

    THE PLANT IS BUILT PER MEMBER, not fished out of the corpus, and two of them could not have been fished out at all. The head's jq and python3 checks refuse only when their tool is MISSING, so no payload distinguishes them on a machine that has both; they are driven against a PATH with that one tool taken out of it. `why-on-edit.py` refuses only a Write of a new plan
    whose slug duplicates an existing one, and the suite's `edit_json` builder emits neither a `tool_name` nor a `file_path`, so its refusal is unreachable from the whole harvested corpus. That is a gap in the corpus rather than in the collapse, and it is closed here.
    """
    env = hook_env()
    members = lifecycle.flat_commands(chain)
    pool = sorted(CORPUS[chain])
    blind = []
    unchanged = []
    for i, member in enumerate(members):
        found = member_plant(member, members[:i], pool, env, tmp_path)
        if found is None:
            blind.append(member["command"])
            continue
        payload, plant_env = found
        crippled = [m for j, m in enumerate(members) if j != i]
        if run_separately(members, payload, plant_env) == run_separately(
            crippled, payload, plant_env
        ):
            unchanged.append(member["command"])
    assert not blind, (
        "no input in this test makes these member(s) of the %s pattern decide anything, so the "
        "differential certifies them for free: %s" % (chain, blind)
    )
    assert not unchanged, (
        "deleting these member(s) from the %s pattern changed NO decision on an input they "
        "themselves refuse, so the comparison is not reading them: %s" % (chain, unchanged)
    )

"""trapguard PostToolUse rules: they INJECT rather than block.

The product is stdout, not the exit code. A rule that exits 0 silently and a rule that exits 0 having warned are indistinguishable without asserting on the text, so every case here is `fires` or `silent` plus, where the message is the point, the needle the message must carry.
"""

import importlib.util
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile

import pytest
from rediacc_ci.ops import login_bench

from rediacc_hooks.tests import hookblocks, hookcases

TRAPGUARD = hookcases.HOOKS / "trapguard" / "dispatch.py"
inject_json = hookcases.inject_json
inject_killed = hookcases.inject_killed


# The dispatcher's ledgers (errors, fires, shown, skips) for every case in this module, never the real `~/.claude/trapguard`: a suite that wrote the live error log would block every session's next stop.
LEDGERS = pathlib.Path(tempfile.gettempdir()) / ("tg-ledgers-%d" % os.getpid())


def run_dispatch(payload: bytes, ledgers: pathlib.Path = LEDGERS, **env: str):
    """The dispatcher as the harness runs it: (rc, stdout, stderr), with its ledgers under `ledgers`."""
    done = subprocess.run(
        ["python3", str(TRAPGUARD), "--posttool"],
        input=payload,
        capture_output=True,
        timeout=hookcases.GUARD_TIMEOUT_S,
        check=False,
        env=dict(os.environ, TRAPGUARD_DIR=str(ledgers), **env),
    )
    return done.returncode, done.stdout.decode("utf-8", "replace"), done.stderr.decode()


def run_inject(payload: str) -> str:
    return run_dispatch(payload.encode())[1]


@pytest.fixture(scope="module", autouse=True)
def _ledgers():
    yield
    shutil.rmtree(LEDGERS, ignore_errors=True)


def inject(spec: tuple[str, str], payload: str, label: str) -> tuple:
    """One trapguard case.

    THE SPEC AND ITS NEEDLE ARE ONE TUPLE, and that is not a style choice. `trap_registry.Registry.inject_cases` reads a `check_inject <fires|silent>` call by taking the LAST quoted argument ON THAT LINE as the needle (`.ci/rediacc_ci/quality/trap_registry.py:414`, the awk `match(line, /"[^"]*"[^"]*$/)` it ports), and `hook_is_live` then asks whether that needle appears in the
    trapguard rule's own source. Spread the needle onto a fourth line and the reader picks up the SPEC as the needle, finds it in no rule body, and every `enforced_by: hook:<rule>` pointer in TRAPS.md reads as one-sided coverage.

    Passing them as two ARGUMENTS is not enough: `ruff format` explodes a call with a magic trailing comma one argument per line, which separated them and turned all five rules one-sided. A tuple is one argument, so it stays on one line whatever the formatter decides about the call around it. A silent case passes "" -- the reader never uses a silent case's needle.
    """
    text, needle = spec
    verb, _, want = text.partition(" ")
    if verb != "check_inject" or want not in ("fires", "silent"):
        raise ValueError("spec must read 'check_inject <fires|silent>': %r" % text)
    return (want, payload, label, needle or None)


def assert_inject(block, want: str, payload: str, label: str, needle: str | None) -> None:
    said = run_inject(payload)
    got = "fires" if said else "silent"
    ok = got == want and (needle is None or needle in said)
    block.note(want, label, ok=ok, detail="got %s" % got)


# THE PHANTOM PROBE's name, planted at runtime by the _phantom fixture below. The rule keys on a path that is UNTRACKED and PRESENT, which is the state a plumbing-built branch leaves files in, and only the filesystem separates a phantom
# from a real deletion. The name carries this process's pid so the case holds in any
# checkout and a crashed earlier run cannot satisfy it.
PHANTOM_NAME = "tg_phantom_probe_%d.txt" % os.getpid()
# THE PROBE LIVES IN A SCRATCH REPOSITORY, never this checkout (2026-10-02): planted at the real root, it was an untracked file any OTHER test finishing under pytest -n saw appear, and the root conftest's tree snapshot errored that test (the nightly's test_housekeeping_cleanup_versions). The rule reads its root from the payload's `cwd`, so the case points there.
PHANTOM_ROOT = pathlib.Path(tempfile.gettempdir()) / ("tg-phantom-%d" % os.getpid())
CASES = [
    inject(
        ("check_inject fires", "cancelled-run-not-passed"),
        inject_json(
            "gh run view 1 --json jobs", '{"conclusion":"cancelled","name":"Quality / Static"}'
        ),
        "trapguard: a cancelled run gets a warning",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "gh run view 1 --json jobs", '{"conclusion":"success","name":"Quality / Static"}'
        ),
        "trapguard CONTROL: an all-success run is NOT warned about",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("gh run view 1 --json jobs", ""),
        "trapguard CONTROL: an empty response does not fire (absence is not a cancellation)",
    ),
    # THE SHAPE THAT WAS DEAD CODE until review of PR #567. A failure-filtered query returning [] contains no word "cancelled" by construction, because the filter removed the cancelled job, so gating on that word made this branch unreachable
    # for the only case it existed to catch.
    inject(
        ("check_inject fires", "cancelled-run-not-passed"),
        inject_json('gh run view 1 --jq .jobs[]|select(.conclusion=="failure")', "[]"),
        "trapguard: a failure-filtered query returning EMPTY is warned about",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("gh run view 1 --json jobs", "[]"),
        "trapguard CONTROL: an empty result from an UNfiltered query is not that shape",
    ),
    # Precision decay, observed LIVE within an hour of the rule shipping: it warned about
    # output reading `cancelled=0`, which is a session performing exactly the check this
    # rule asks for and finding nothing. Counting cancelled jobs must not be punished.
    inject(
        ("check_inject silent", ""),
        inject_json("gh run view 1 --json jobs", "success=44 skipped=39 cancelled=0 failure=1"),
        "trapguard CONTROL: a cancelled COUNT of zero is the good behaviour, not the trap",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("gh run view 1 --json jobs", '{"cancelled": 0, "failure": 1}'),
        "trapguard CONTROL: the JSON zero-count shape is silent too",
    ),
    inject(
        ("check_inject fires", "cancelled-run-not-passed"),
        inject_json("gh run view 1 --json jobs", "success=40 cancelled=3 failure=1"),
        "trapguard: a NON-zero cancelled count still fires",
    ),
    # The one that matters: a zero count must not MASK a real cancellation beside it.
    inject(
        ("check_inject fires", "cancelled-run-not-passed"),
        inject_json(
            "gh run view 1 --json jobs", 'cancelled=0\n{"conclusion":"cancelled","name":"Quality"}'
        ),
        "trapguard: a zero count does not mask a real cancelled conclusion",
    ),
    inject(
        ("check_inject fires", "phantom-deletion-diff"),
        inject_json(
            "git diff somebranch -- " + PHANTOM_NAME,
            " %s | 462 ------\n 1 file changed, 462 deletions(-)" % PHANTOM_NAME,
            cwd=str(PHANTOM_ROOT),
        ),
        "trapguard: all-deletions diff for an UNTRACKED file still on disk is warned about",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git diff somebranch -- gone/never-existed.sh",
            " gone/never-existed.sh | 462 ------\n 1 file changed, 462 deletions(-)",
        ),
        "trapguard CONTROL: the SAME output for an absent path stays silent",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git diff somebranch",
            " .claude/hooks/test-hooks.sh | 20 +++---\n"
            " 1 file changed, 12 insertions(+), 8 deletions(-)",
        ),
        "trapguard CONTROL: a normal mixed diff stays silent",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git diff --cached somebranch",
            " .claude/hooks/test-hooks.sh | 462 ------\n 1 file changed, 462 deletions(-)",
        ),
        "trapguard CONTROL: --cached is exempt (the index IS the subject there)",
    ),
    # THE FALSE POSITIVE THIS RULE SHIPPED WITH, for one hour. A TRACKED file that simply lost lines is a normal diff, and the first version fired on it because it keyed on "the file exists". Existence narrows; tracked-ness decides.
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git diff --stat package-lock.json",
            " package-lock.json | 27 -------\n 1 file changed, 27 deletions(-)",
        ),
        "trapguard CONTROL: a TRACKED file losing lines is an ordinary diff, not a phantom",
    ),
    inject(
        ("check_inject fires", "interrupted-cleanup-skipped"),
        inject_killed(
            "python3 -c mutate; bash suite.sh; cp /tmp/worklist.py.orig .claude/hooks/stop/worklist.py",
            "mutated: guard neutered",
            True,
        ),
        "trapguard: an interrupted command whose tail was a restore is warned about",
    ),
    # The two conditions are INDEPENDENT alternatives, not one gated behind the other, which is the exact defect review found in the sibling rule: the harness reports a kill through `interrupted` on some paths and the timeout text on others, so either alone must be enough.
    inject(
        ("check_inject fires", "interrupted-cleanup-skipped"),
        inject_killed(
            "mutate.sh; bash suite.sh; git checkout -- src/x.py",
            "Command timed out after 2m 0s",
            False,
        ),
        "trapguard: the timeout TEXT alone fires without the interrupted flag",
    ),
    inject(
        ("check_inject fires", "interrupted-cleanup-skipped"),
        inject_killed("mutate.sh; bash suite.sh; cp x.orig x", "", True),
        "trapguard: the interrupted FLAG alone fires without the timeout text",
    ),
    inject(
        ("check_inject silent", ""),
        inject_killed("mutate.sh; bash suite.sh; cp /tmp/x.orig src/x.py", "all done", False),
        "trapguard CONTROL: the same command completing is not warned about",
    ),
    # A restore that IS the command has no earlier step it could have stranded.
    inject(
        ("check_inject silent", ""),
        inject_killed("git restore src/x.py", "", True),
        "trapguard CONTROL: a bare restore with no preceding step stays silent",
    ),
    inject(
        ("check_inject silent", ""),
        inject_killed("npm test; echo done", "Command timed out after 2m 0s", True),
        "trapguard CONTROL: interrupted with nothing to put back stays silent",
    ),
    # history-rewrite-controls. The FIRES/CONTROL pair below differs by exactly one path segment, which is the whole point: the wider prefix is what deleted a live .gitkeep while removing 0.00 MB of history, and the narrower one is the correct command. A rule that cannot tell those two apart would not have caught it.
    inject(
        ("check_inject fires", "user-guide/.gitkeep"),
        inject_json(
            "git -C /tmp/m.git filter-repo --force --path packages/www/public/assets/videos --invert-paths",
            "",
        ),
        "trapguard: an --invert-paths prefix with a LIVE tracked file under it fires",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git -C /tmp/m.git filter-repo --force --path packages/www/public/assets/videos/solutions --invert-paths",
            "",
        ),
        "trapguard CONTROL: the SAME command one segment narrower (0 tracked) stays silent",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git -C /tmp/m.git filter-repo --force --path packages/www/public/media --invert-paths",
            "",
        ),
        "trapguard CONTROL: an --invert-paths prefix with nothing tracked under it stays silent",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "git -C /tmp/m.git filter-repo --force --path packages/www/public/assets/tutorials/audio --invert-paths",
            "",
        ),
        "trapguard CONTROL: the untracked audio cache prefix stays silent too",
    ),
    # The two arms are INDEPENDENT, not nested. This one is silent on arm 1 (nothing tracked under the path) and must still fire on arm 2.
    inject(
        ("check_inject fires", "history-rewrite-no-baseline"),
        inject_json(
            "git -C /tmp/m.git filter-repo --force --path packages/www/public/media --invert-paths --message-callback /tmp/strip-ai.py",
            "",
        ),
        "trapguard: a message-callback fires on arm 2 even when arm 1 has nothing to say",
    ),
    # A heredoc BODY is written, not run. Prose describing the rewrite hazard fed the matcher its own trigger words and produced a warning about a rewrite that never happened; the second control proves the stripper eats the body ONLY, so a real command sharing the line-set with a heredoc still fires.
    inject(
        ("check_inject silent", ""),
        inject_json(
            "cat > notes.md <<'MD'\nnever run git filter-repo --message-callback here\nMD", ""
        ),
        "trapguard CONTROL: a rewrite named inside a heredoc BODY is prose, not a run",
    ),
    inject(
        ("check_inject fires", "history-rewrite-no-baseline"),
        inject_json(
            "cat > notes.md <<'MD'\n"
            "prose\n"
            "MD\n"
            "git filter-repo --force --message-callback /tmp/strip.py",
            "",
        ),
        "trapguard: a real rewrite AFTER a heredoc still fires",
    ),
    # THE JUST-IN-TIME HINT. The operator asked, 2026-08-26: "you had known how and when to use verify-rebase because you built it -- is there any hint?" There was none: `worklist.py --git` was referenced by ZERO commands, agents and docs, so the capability existed and the affordance did not. trapguard is the right surface because it never blocks and already exists to say "you just
    # did X".
    #
    # BOTH SIGNALS REQUIRED -- a rebase COMMAND and real rebase OUTPUT -- so a no-op rebase stays quiet and a mention cannot trigger it.
    inject(
        ("check_inject fires", "rebase-unverified"),
        inject_json(
            "git rebase origin/0826-2",
            "Rebasing (1/18)Successfully rebased and updated refs/heads/0826-3.",
        ),
        "trapguard: a completed rebase points at verify-rebase",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("git rebase origin/main", "Current branch 0826-3 is up to date."),
        "trapguard CONTROL: a no-op rebase has nothing to verify",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json('echo "run git rebase later"', "Successfully rebased and updated refs/heads/x"),
        "trapguard CONTROL: a rebase named in a string is not a rebase",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("git filter-repo --analyze", "Processed 6177 commits"),
        "trapguard CONTROL: --analyze is a READ of history and is never warned about",
    ),
    # bws-auth-failure. ONE CASE PER MEASURED STRING, because the strings are the whole evidence base: they were taken 2026-09-06 against bws 2.1.0 with deliberately bogus tokens, and the string a genuinely EXPIRED token prints has never been seen here. The default-on arm is what covers that unseen one, so it gets a case of its own with a string nobody has ever measured.
    inject(
        ("check_inject fires", "bws-auth-failure"),
        inject_json("bws secret list", 'Error: [400 Bad Request] {"error":"invalid_client"}'),
        "trapguard: a bws invalid_client failure points at the rotation procedure",
    ),
    inject(
        ("check_inject fires", "bws-auth-failure"),
        inject_json("bws secret list --output json", "Error: Doesn't contain a decryption key"),
        "trapguard: a garbled token's decryption-key error fires too",
    ),
    inject(
        ("check_inject fires", "scripts/dev/bws-rotate.py"),
        inject_json("bws secret get abc", "error: the access token could not be validated"),
        "trapguard: an UNMEASURED auth error still fires, because the default is on",
    ),
    # THE ONE BRANCH THAT MUST STAY SILENT, and the reason it is not a taste question: `Missing access token` means the variable is unset. Nothing expired, and a rotation fixes nothing. A rule written as "fire on any bws error" gets exactly this case wrong.
    inject(
        ("check_inject silent", ""),
        inject_json("bws secret list", "Error: Missing access token"),
        "trapguard CONTROL: an UNSET variable is wiring, not a rotation, and says nothing",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("bws secret list --color no", '[{"key":"ALPHA","value":"x"}]'),
        "trapguard CONTROL: a bws listing that WORKED is never warned about",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json('echo "run bws secret list later"', "Error: Missing token, invalid_client"),
        "trapguard CONTROL: bws named inside a string is not a bws run",
    ),
    # The two scripts whose names START with `bws` print the notice from their own failure paths. Firing here would double every message they already emit, which is the precision decay this tier's other rules were retuned for.
    inject(
        ("check_inject silent", ""),
        inject_json(
            "scripts/ops/bws-map-refresh.py --dry-run",
            'bws secret list exited 1: [400 Bad Request] {"error":"invalid_client"}',
        ),
        "trapguard CONTROL: a script whose NAME begins with bws is not the bws binary",
    ),
    # 2026-09-24, both live false positives. A usage error never reached Bitwarden; `bws` inside a quoted grep pattern after a `|` is not a pipe into bws.
    inject(
        ("check_inject silent", ""),
        inject_json(
            'bws secret create FULL_CI "" proj',
            "error: value must not be empty\n\nFor more information, try '--help'.",
        ),
        "trapguard CONTROL: a bws usage error is not an auth failure",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            'gh run view 1 --log-failed | grep -iE "error|bws|token"',
            "error: the access token could not be validated",
        ),
        "trapguard CONTROL: bws after a | INSIDE a quoted pattern is not a bws run",
    ),
    # The pair that proves neither fix went too far: a real auth string still fires beside usage-shaped noise, and a real pipe into bws still counts.
    inject(
        ("check_inject fires", "bws-auth-failure"),
        inject_json(
            "bws secret list",
            'Error: [400 Bad Request] {"error":"invalid_client"}\nFor more information, try \'--help\'.',
        ),
        "trapguard: a rotation marker still fires even beside usage-shaped text",
    ),
    inject(
        ("check_inject fires", "bws-auth-failure"),
        inject_json("echo x | bws secret list", "error: the access token could not be validated"),
        "trapguard: a real pipe into bws still counts as a bws run",
    ),
    # bench-login-is-the-agents-step (operator order 2026-10-30). The firing output is the measured one, .ci/cache/live-proof/lp-d70f12649b8f.log.
    inject(
        ("check_inject fires", "npm run login:bench"),
        inject_json(
            "./rdc.sh --config eu-bench machine status hostinger -o json",
            '{"success":false,"errors":[{"message":"The config token could not be renewed because this device\'s login is tied to another network address. Your IP address changed, and this login only works from the old one."}]}',
        ),
        "trapguard: an eu-bench IP-rebind failure names npm run login:bench",
    ),
    inject(
        ("check_inject fires", "bench-login-is-the-agents-step"),
        inject_json(
            "cd /x && REDIACC_CONFIG=eu-bench ./rdc.sh auth status",
            "Not logged in. Humans should run `rdc auth login`.",
        ),
        "trapguard: a REDIACC_CONFIG=eu-bench prefix with no login fires too",
    ),
    inject(
        ("check_inject fires", "bench-login-is-the-agents-step"),
        inject_json(
            "./rdc.sh --config=eu-bench term connect hostinger -c true 2>&1 | tail -5",
            "Your IP address changed, and this login only works from the old one.",
        ),
        "trapguard: the --config= spelling and a pipe after it still fire",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "./rdc.sh --config eu-bench machine status hostinger -o json",
            '{"success":true,"data":{"machine":"hostinger"}}',
        ),
        "trapguard CONTROL: an eu-bench run that printed no login error is not told to log in",
    ),
    inject(
        ("check_inject fires", "npm run login:bench -- --region us"),
        inject_json(
            "./rdc.sh --config us-bench machine status hostinger",
            "Your IP address changed, and this login only works from the old one.",
        ),
        "trapguard: a us-bench login failure names the us region's login (PLAN-multi-region-bench W5)",
    ),
    inject(
        ("check_inject fires", "npm run login:bench -- --region asia"),
        inject_json(
            "cd /x && REDIACC_CONFIG=asia-bench ./rdc.sh auth status",
            "Not logged in. Humans should run `rdc auth login`.",
        ),
        "trapguard: a REDIACC_CONFIG=asia-bench prefix names the asia region's login (review f21aec00.1)",
    ),
    inject(
        ("check_inject fires", "bench-login-asia bws profile"),
        inject_json(
            "./rdc.sh --config asia-bench machine status hostinger",
            "Your IP address changed, and this login only works from the old one.",
        ),
        "trapguard: the message names the region's own login profile, not bench-login-eu (review f21aec00.2)",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "cd /x && REDIACC_CONFIG=asia-benchmark ./rdc.sh auth status",
            "Not logged in. Humans should run `rdc auth login`.",
        ),
        "trapguard CONTROL: a REDIACC_CONFIG value that only starts with a bench name is not a bench run",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "./rdc.sh --config eu-benchmark machine status hostinger",
            "Your IP address changed, and this login only works from the old one.",
        ),
        "trapguard CONTROL: a config name that only starts with a bench name is not a bench run",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "./rdc.sh --config eu-remote machine status hostinger",
            "this device's login is tied to another network address. Your IP address changed",
        ),
        "trapguard CONTROL: another config keeps human login and says nothing",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            'echo "./rdc.sh --config eu-bench failed: tied to another network address"',
            "./rdc.sh --config eu-bench failed: tied to another network address",
        ),
        "trapguard CONTROL: eu-bench named inside a string is not an eu-bench run",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "./rdc.sh --config eu-bench machine status hostinger -o json",
            '{"success":true,"data":{"machine":"hostinger"}}',
        ),
        "trapguard CONTROL: an eu-bench run that worked is never warned about",
    ),
    # shape-lessons (PLAN-experience-feedback P3): the REAL corpus, so the TRAPS seed no-cacheprovider-vs-strict-config is judged where it lives. The firing output is the measured one (rc 4 under the repo's --strict-config, 2026-11-10).
    inject(
        ("check_inject fires", "trapguard[shape-lessons]"),
        inject_json(
            "PYTHONPATH=.claude pytest -q -p no:cacheprovider .ci/rediacc_ci/tests/x.py",
            "no tests ran in 0.10s\nERROR: Unknown config option: cache_dir",
        ),
        "trapguard: a pytest run with -p no:cacheprovider that collected nothing names the lesson",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json(
            "pytest -q -p no:cacheprovider .ci/rediacc_ci/tests/x.py", "12 passed in 0.40s"
        ),
        "trapguard CONTROL: the same flag on a run that collected tests says nothing",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json("pytest -q .ci/rediacc_ci/tests/x.py", "no tests ran in 0.01s"),
        "trapguard CONTROL: an empty run WITHOUT the flag is not this lesson",
    ),
    inject(
        ("check_inject silent", ""),
        inject_json('echo "pytest -p no:cacheprovider"', "no tests ran"),
        "trapguard CONTROL: the flag named inside an echo is not a pytest run",
    ),
]


@pytest.fixture(scope="module")
def _phantom():
    """The untracked-but-present file the phantom case needs, in a scratch git repository removed afterwards."""
    PHANTOM_ROOT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "init", "-q", str(PHANTOM_ROOT)], check=True)
    path = PHANTOM_ROOT / PHANTOM_NAME
    path.write_text("x\n", encoding="utf-8")
    yield path
    shutil.rmtree(PHANTOM_ROOT, ignore_errors=True)


@pytest.mark.xdist_group("hooks-trapguard")
@pytest.mark.usefixtures("_phantom")
def test_every_trapguard_rule_fires_and_stays_silent_where_it_should():
    block = hookblocks.Block("trapguard")
    for want, payload, label, needle in CASES:
        assert_inject(block, want, payload, label, needle)
    block.done()


# --- the dispatcher contract (plan sections 4.3.1, 4.3.2, 4.3.4 and 4.3.7) ----- Plain asserts rather than `hookblocks`, so the label golden is untouched: these cases are about the dispatcher, not about any one rule's verdict.
#
# A payload two rules fire on: the cancelled-run rule, then (later in RULES) the rebase rule.
TWO_RULES = hookcases._j(
    {
        "tool_name": "Bash",
        "cwd": hookcases.TEST_REPO_ROOT,
        "tool_input": {"command": "gh run view 1 --json jobs; git rebase origin/main"},
        "tool_response": {
            "stdout": '{"conclusion":"cancelled"}\nSuccessfully rebased and updated refs/heads/x.',
            "stderr": "",
        },
    }
)


def _lines(path: pathlib.Path) -> list[str]:
    return path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def test_a_raising_rule_is_logged_and_the_next_rule_still_injects(tmp_path):
    rc, out, err = run_dispatch(
        TWO_RULES.encode(), tmp_path, TRAPGUARD_FAULT="cancelled-run-not-passed"
    )
    assert rc == 0
    assert "Traceback" not in err
    assert "rebase-unverified" in out, "a later rule must still inject past a raising one"
    assert "cancelled-run-not-passed]" not in out
    rows = [json.loads(line) for line in _lines(tmp_path / "errors.jsonl")]
    assert rows == [
        {"exc_type": "RuntimeError", "rule": "cancelled-run-not-passed", "ts": rows[0]["ts"]}
    ]


def test_without_a_fault_both_rules_inject_and_nothing_is_logged(tmp_path):
    """The control for the case above: the same payload with no plant fires BOTH rules and logs no error, so the case above is measuring the plant."""
    rc, out, _ = run_dispatch(TWO_RULES.encode(), tmp_path)
    assert rc == 0
    assert "cancelled-run-not-passed]" in out
    assert "rebase-unverified" in out
    assert not (tmp_path / "errors.jsonl").exists()


def test_a_payload_over_the_bound_exits_clean_and_records_the_skip(tmp_path):
    spec = importlib.util.spec_from_file_location("tg_dispatch", TRAPGUARD)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    body = json.dumps(
        {
            "tool_input": {"command": "gh run view 1 --log"},
            "tool_response": {"stdout": "cancelled " + "x" * module.MAX_PAYLOAD},
        }
    ).encode()
    payload = body[: module.MAX_PAYLOAD + 1]
    assert len(payload) == module.MAX_PAYLOAD + 1
    rc, out, err = run_dispatch(payload, tmp_path)
    assert rc == 0
    assert "Traceback" not in err
    assert out == "", "a response-reading rule ran on a truncated response"
    skips = [json.loads(line) for line in _lines(tmp_path / "skips.jsonl")]
    assert len(skips) == 1
    assert "cancelled-run-not-passed" in skips[0]["skipped"]
    assert not (tmp_path / "errors.jsonl").exists()


def test_a_payload_over_the_bound_keeps_its_cwd_and_session():
    """PR #595 review F1: the over-bound path left `event` empty, so the response-free rules judged the hook's own directory and lost the per-session dedupe. The head carries both fields ahead of `tool_input`; a `cwd` inside the command's own input is not the event's."""
    spec = importlib.util.spec_from_file_location("tg_dispatch", TRAPGUARD)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    body = json.dumps(
        {
            "session_id": "sess-f1",
            "cwd": "/srv/checkout",
            "tool_input": {"command": "git status", "cwd": "/not/the/event"},
            "tool_response": {"stdout": "x" * module.MAX_PAYLOAD},
        }
    )
    payload = body[: module.MAX_PAYLOAD + 1]
    assert module._scalar_from_truncated(payload, "cwd") == "/srv/checkout"
    assert module._scalar_from_truncated(payload, "session_id") == "sess-f1"
    # CONTROL: with no top-level cwd in the head, the nested one is NOT taken.
    nested = json.dumps(
        {"tool_input": {"command": "git status", "cwd": "/not/the/event"}, "tool_response": {}}
    )
    assert module._scalar_from_truncated(nested, "cwd") == ""


def _session_payload(session: str, nonce: str) -> bytes:
    return hookcases._j(
        {
            "tool_name": "Bash",
            "session_id": session,
            "cwd": hookcases.TEST_REPO_ROOT,
            "tool_input": {"command": "gh run view 1 --json jobs"},
            "tool_response": {
                "stdout": '{"conclusion":"cancelled","n":"%s"}' % nonce,
                "stderr": "",
            },
        }
    ).encode()


def test_a_rule_speaks_once_per_session_and_logs_no_response_bytes(tmp_path):
    nonce = "tgnonce%d" % os.getpid()
    said = [run_dispatch(_session_payload("sess-a", nonce), tmp_path)[1] for _ in range(2)]
    assert "cancelled-run-not-passed" in said[0]
    assert said[1] == "", "the second identical payload in one session must be suppressed"
    fires = [json.loads(line) for line in _lines(tmp_path / "fires.jsonl")]
    assert [(f["rule"], f["session"]) for f in fires] == [("cancelled-run-not-passed", "sess-a")]
    assert set(fires[0]) == {"rule", "ts", "session"}

    fresh = run_dispatch(_session_payload("sess-b", nonce), tmp_path)[1]
    assert "cancelled-run-not-passed" in fresh, "a fresh session must hear the rule again"
    assert len(_lines(tmp_path / "fires.jsonl")) == 2

    for ledger in tmp_path.iterdir():
        text = ledger.read_text(encoding="utf-8")
        assert nonce not in text, "%s carries tool_response bytes" % ledger.name
        assert "conclusion" not in text, "%s carries tool_response bytes" % ledger.name


# --- `--git rebase-status` against a REAL halted rebase, one per conflict kind ---- The selftest's classifier controls prove the ARITHMETIC over hand-written stage tables; only a real halt proves the verb reads what git actually writes into .git/rebase-merge and the index. The harness refuses to hand back a fixture that did not halt, which already caught a broken fixture of its
# own: the two submodule commits were linear, so git took the descendant and nothing conflicted.
GIT_FIXTURE = hookcases.ROOT / ".ci" / "scripts" / "test" / "lib" / "git-fixture.sh"
WORKLIST = hookcases.HOOKS / "stop" / "worklist.py"


def _fixture_rebase(kind: str) -> str:
    """The fixture's own directory, or "" when it did not halt. Same bytes as the suite ran: the library is bash, so it is sourced rather than transcribed."""
    done = subprocess.run(
        ["bash", "-c", 'source "$1"; git_fixture_rebase "$2"', "--", str(GIT_FIXTURE), kind],
        capture_output=True,
        stdin=subprocess.DEVNULL,
        timeout=600,
        check=False,
    )
    return done.stdout.decode().strip() if done.returncode == 0 else ""


def _fixture_cleanup(directory: str) -> None:
    subprocess.run(
        ["bash", "-c", 'source "$1"; git_fixture_cleanup "$2"', "--", str(GIT_FIXTURE), directory],
        capture_output=True,
        stdin=subprocess.DEVNULL,
        timeout=300,
        check=False,
    )


def _worklist_git(directory: str, *args: str) -> str:
    done = subprocess.run(
        ["python3", str(WORKLIST), "--git", *args],
        cwd=directory,
        # f514a66232: the git verbs root at project_start(), CLAUDE_PROJECT_DIR first, so the fixture is pinned there rather than left to cwd.
        env={**os.environ, "CLAUDE_PROJECT_DIR": directory},
        capture_output=True,
        stdin=subprocess.DEVNULL,
        timeout=600,
        check=False,
    )
    return (done.stdout + done.stderr).decode("utf-8", "replace")


def _unmerged(directory: str) -> int:
    done = subprocess.run(
        ["git", "ls-files", "-u"],
        cwd=directory,
        capture_output=True,
        check=False,
        timeout=120,
    )
    return len([line for line in done.stdout.decode().splitlines() if line.strip()])


@pytest.mark.xdist_group("hooks-trapguard")
@pytest.mark.parametrize("kind", ["registry", "judgement", "gitlink"])
def test_rebase_status_reads_a_real_halt(kind):
    block = hookblocks.Block("rebase-status/" + kind)
    directory = _fixture_rebase(kind)
    assert directory, "git-fixture: '%s' did not halt" % kind
    try:
        said = _worklist_git(directory, "rebase-status")
        ok = "rebase HALTED" in said and re.search(r"-> %s\b" % re.escape(kind), said) is not None
        block.note(
            0,
            "rebase-status reads a real %s halt and classifies it" % kind,
            ok=ok,
            detail=said[:200],
        )
    finally:
        _fixture_cleanup(directory)
    block.done()


# STEP 3: resolve-gitlinks may now WRITE, and these are the two halves that make that safe. The happy path resolves a real halt end to end; the guard refuses a MIXED conflict set rather than half-resolving it, because a half-resolved index reads as nearly done and the next --continue then fails for a reason that no longer names the submodule.
@pytest.mark.xdist_group("hooks-trapguard")
def test_resolve_gitlinks_clears_a_real_gitlink_halt():
    block = hookblocks.Block("resolve-gitlinks/happy")
    directory = _fixture_rebase("gitlink-rebased")
    assert directory, "git-fixture: gitlink-rebased did not halt"
    try:
        said = _worklist_git(directory, "resolve-gitlinks", "--execute")
        left = _unmerged(directory)
        block.note(
            0,
            "resolve-gitlinks --execute clears a real gitlink halt",
            ok="command(s) ran" in said and left == 0,
            detail="left %d unmerged: %s" % (left, said[:160]),
        )
    finally:
        _fixture_cleanup(directory)
    block.done()


@pytest.mark.xdist_group("hooks-trapguard")
def test_resolve_gitlinks_refuses_a_mixed_conflict_set():
    block = hookblocks.Block("resolve-gitlinks/mixed")
    directory = _fixture_rebase("mixed")
    assert directory, "git-fixture: mixed did not halt"
    try:
        before = _unmerged(directory)
        said = _worklist_git(directory, "resolve-gitlinks", "--execute")
        after = _unmerged(directory)
        block.note(
            2,
            "resolve-gitlinks refuses a MIXED set and changes nothing",
            ok="non-gitlink conflict" in said and before == after,
            detail="%d -> %d unmerged: %s" % (before, after, said[:160]),
        )
    finally:
        _fixture_cleanup(directory)
    block.done()


def _git_in(directory: str, *args: str) -> str:
    done = subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=directory,
        capture_output=True,
        check=True,
        timeout=120,
    )
    return done.stdout.decode().strip()


PAD = "\n".join("pad%d=0" % i for i in range(20))


def test_verify_rebase_names_a_commit_the_base_partly_made(tmp_path):
    """2026-10-21: a branch commit overlapping a hotfix on main was replayed with a smaller patch, and the refusal named neither the commit nor where it went."""
    repo = str(tmp_path / "r")
    os.makedirs(repo)
    _git_in(repo, "init", "-q", "-b", "main")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=1\n%s\nb=1\n" % PAD)
    _git_in(repo, "add", "costs.txt")
    _git_in(repo, "commit", "-q", "-m", "base")
    _git_in(repo, "checkout", "-q", "-b", "0101-1")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=2\n%s\nb=2\n" % PAD)
    _git_in(repo, "commit", "-q", "-am", "chore: refresh costs")
    snap = tmp_path / "pre.snap"
    snap.write_text(_worklist_git(repo, "snapshot"))
    _git_in(repo, "checkout", "-q", "main")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=2\n%s\nb=1\n" % PAD)
    _git_in(repo, "commit", "-q", "-am", "fix: hotfix a")
    _git_in(repo, "checkout", "-q", "0101-1")
    _git_in(repo, "rebase", "-q", "main")
    twin = _git_in(repo, "log", "-1", "--format=%h")
    said = _worklist_git(repo, "verify-rebase", str(snap), "main")
    assert "REFUSED" in said, said
    assert "chore: refresh costs" in said, said
    assert "same subject in the new range: %s" % twin in said, said


def test_verify_rebase_names_every_same_subject_candidate(tmp_path):
    """When several new-range commits share the missing one's subject, every one is named, since the newest need not be the replay."""
    repo = str(tmp_path / "r")
    os.makedirs(repo)
    _git_in(repo, "init", "-q", "-b", "main")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=1\n%s\nb=1\n" % PAD)
    with open(os.path.join(repo, "other.txt"), "w") as fh:
        fh.write("x=1\n")
    _git_in(repo, "add", "costs.txt", "other.txt")
    _git_in(repo, "commit", "-q", "-m", "base")
    _git_in(repo, "checkout", "-q", "-b", "0101-1")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=2\n%s\nb=2\n" % PAD)
    _git_in(repo, "commit", "-q", "-am", "chore: refresh costs")
    with open(os.path.join(repo, "other.txt"), "w") as fh:
        fh.write("x=2\n")
    _git_in(repo, "commit", "-q", "-am", "chore: refresh costs")
    snap = tmp_path / "pre.snap"
    snap.write_text(_worklist_git(repo, "snapshot"))
    _git_in(repo, "checkout", "-q", "main")
    with open(os.path.join(repo, "costs.txt"), "w") as fh:
        fh.write("a=2\n%s\nb=1\n" % PAD)
    _git_in(repo, "commit", "-q", "-am", "fix: hotfix a")
    _git_in(repo, "checkout", "-q", "0101-1")
    _git_in(repo, "rebase", "-q", "main")
    shorts = _git_in(repo, "log", "--format=%h", "main..HEAD").split()
    said = _worklist_git(repo, "verify-rebase", str(snap), "main")
    assert "REFUSED" in said, said
    assert "same subject in the new range: %s" % ", ".join(shorts) in said, said


def test_the_bench_login_markers_are_the_login_bench_markers():
    """Review dae87b66.5: the hook cannot import `.ci/`, so it keeps a copy of `login_bench.LOGIN_NEEDED_MARKERS`; the two must stay the same tuple, in order."""
    spec = importlib.util.spec_from_file_location("trapguard_dispatch_markers", TRAPGUARD)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.BENCH_LOGIN_MARKERS, "the hook's copy is empty; the parity pin compared nothing"
    assert tuple(module.BENCH_LOGIN_MARKERS) == tuple(login_bench.LOGIN_NEEDED_MARKERS)


# --- shape-lessons against fixture sources (PLAN-experience-feedback P3) -----------
SHAPES_PY = hookcases.HOOKS / "trapguard" / "shapes.py"

POST_TRAPS = """# Traps

## A fixture post lesson
Trap-Id: fixture-post
Enforced-By: shape:fixture-post
Residue:
Shape: post ^make\\b
Shape-Output: boom
Shape-Say: make printed boom
Shape-Fires: make all => boom
Shape-Silent: make all => fine
Shape-Silent: echo make => boom

body
"""


def _shape_world(tmp_path, traps="# Traps\n", notes=None):
    root = tmp_path / "root"
    (root / "docs" / "agent-reference").mkdir(parents=True)
    (root / "docs" / "agent-reference" / "TRAPS.md").write_text(traps, encoding="utf-8")
    memory = tmp_path / "memory"
    memory.mkdir()
    for stem, text in (notes or {}).items():
        (memory / ("%s.md" % stem)).write_text(text, encoding="utf-8")
    return {"SHAPE_ROOT": str(root), "SHAPE_MEMORY_DIR": str(memory)}


def _post(tmp_path, env, command, output):
    return run_dispatch(inject_json(command, output).encode(), tmp_path / "ledgers", **env)


def test_a_fixture_post_shape_fires_only_where_its_samples_say(tmp_path):
    env = _shape_world(tmp_path, POST_TRAPS)
    rc, out, err = _post(tmp_path, env, "cd /x && make all", "boom")
    assert rc == 0, err
    assert "trapguard[shape-lessons]: lesson fixture-post: make printed boom" in out
    assert _post(tmp_path, env, "make all", "fine")[1] == ""
    assert _post(tmp_path, env, 'echo "make all"', "boom")[1] == ""


def test_a_post_shape_whose_silent_sample_fires_is_not_loaded(tmp_path):
    """The control for the case above: the SAME shape with a Silent sample its regex matches says nothing on the output that fired there."""
    broken = POST_TRAPS.replace("Shape-Silent: make all => fine", "Shape-Silent: make all => boom")
    env = _shape_world(tmp_path, broken)
    rc, out, err = _post(tmp_path, env, "make all", "boom")
    assert rc == 0, err
    assert out == ""


def test_a_post_shape_that_does_not_compile_is_not_loaded(tmp_path):
    broken = POST_TRAPS.replace("Shape: post ^make\\b", "Shape: post ^make(")
    assert broken != POST_TRAPS, "the plant did not apply"
    env = _shape_world(tmp_path, broken)
    assert _post(tmp_path, env, "make all", "boom")[1] == ""


def test_a_memory_note_post_shape_fires(tmp_path):
    note = (
        "---\nname: n\ndescription: a fixture memory lesson\n---\n\nbody\n\n"
        "Shape: post ^tar\\b\nShape-Output: Cannot open\n"
        "Shape-Fires: tar xf a.tar => tar: a.tar: Cannot open\n"
        "Shape-Silent: tar xf a.tar => ok\n"
    )
    env = _shape_world(tmp_path, notes={"feedback_tar": note})
    out = _post(tmp_path, env, "tar xf b.tar", "tar: b.tar: Cannot open: No such file")[1]
    assert "lesson feedback_tar: a fixture memory lesson" in out
    assert "feedback_tar.md" in out


def test_an_output_that_shows_no_trap_never_imports_shellscan(tmp_path):
    """The cost claim in shapes.py: the output regex runs first, so the common call parses no command."""
    env = _shape_world(tmp_path, POST_TRAPS)
    probe = (
        "import importlib.util, sys\n"
        "spec = importlib.util.spec_from_file_location('s', %r)\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "quiet = m.post_notes('make all', 'fine', %r)\n"
        "print(quiet, 'rediacc_hooks.shellscan' in sys.modules)\n"
        "loud = m.post_notes('make all', 'boom', %r)\n"
        "print(bool(loud), 'rediacc_hooks.shellscan' in sys.modules)\n"
    ) % (str(SHAPES_PY), env["SHAPE_ROOT"], env["SHAPE_ROOT"])
    done = subprocess.run(
        ["python3", "-c", probe],
        capture_output=True,
        text=True,
        check=False,
        env=dict(os.environ, SHAPE_MEMORY_DIR=env["SHAPE_MEMORY_DIR"], PYTHONPATH=""),
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    assert done.stdout.splitlines() == ["[] False", "True True"]


def test_memory_dir_follows_a_worktree_to_its_main_checkout(tmp_path, monkeypatch):
    """A lease or worktree shares the main checkout's memory, so the munged name is the main checkout's."""
    spec = importlib.util.spec_from_file_location("trapguard_shapes_memdir", SHAPES_PY)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    main = tmp_path / "main"
    common = main / ".git"
    (common / "worktrees" / "w1").mkdir(parents=True)
    (common / "worktrees" / "w1" / "commondir").write_text("../..\n", encoding="utf-8")
    tree = main / ".claude" / "worktrees" / "w1"
    tree.mkdir(parents=True)
    (tree / ".git").write_text("gitdir: %s\n" % (common / "worktrees" / "w1"), encoding="utf-8")
    monkeypatch.delenv("SHAPE_MEMORY_DIR", raising=False)
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "cfg"))
    munged = re.sub(r"[^A-Za-z0-9]", "-", str(main.resolve()))
    want = tmp_path / "cfg" / "projects" / munged / "memory"
    assert module.memory_dir(tree) == want
    assert module.memory_dir(main) == want
    monkeypatch.setenv("SHAPE_MEMORY_DIR", "")
    assert module.memory_dir(tree) is None

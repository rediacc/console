"""Both-ways test for the `sudo -E` rule in `.ci/scripts/quality/check_workflows.py`.

THE BUG IT GUARDS. ubuntu-26.04 ships sudo-rs, where `sudo -E` prints "preserving the entire environment is not supported, '-E' is ignored" and drops CI, RUNNER_TEMP, HOME and VM_NET_BASE. renet then wrote its keys under /root/.renet and OPS Provision failed at the SSH step (nightly run 42779243944). The portable form is `sudo env "NAME=value" cmd`.
"""

import pathlib

from rediacc_ci.tests.gates import harness, workflow_rule


def _write_run(path: pathlib.Path, command: str) -> None:
    body = [
        "name: fixture",
        "on: push",
        "jobs:",
        "  j:",
        "    runs-on: ubuntu-latest",
        "    steps:",
        "      - run: |",
        "          %s" % command,
    ]
    path.write_text("\n".join(body) + "\n", encoding="utf-8")


def test_flags_sudo_e(gate):
    gate.log_test("a run step using `sudo -E` must fail")
    for command in (
        "sudo -E node cli.cjs ops up",
        "STATUS=$(sudo -E node cli.cjs ops status -o json)",
        "sudo --preserve-env node cli.cjs ops up",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "bad.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(1, result, "`%s` must fail" % command)
            gate.assert_contains(result.combined, "bad.yml:8", "cites file:line")
            gate.assert_contains(result.combined, "sudo env", "names the remedy")
    gate.log_pass("flags sudo -E and --preserve-env, with file:line and the remedy")


def test_sudo_env_and_comments_pass(gate):
    gate.log_test("CONTROL: `sudo env NAME=value` and a commented mention pass")
    for command in (
        'sudo env "RENET_DATA_DIR=$RUNNER_TEMP/renet" node cli.cjs ops up',
        "# sudo -E is a no-op on sudo-rs",
        "sudo -n true",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "ok.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(0, result, "`%s` must pass" % command)
    gate.log_pass("sudo env, a comment, and other sudo flags stay silent")


def test_flags_sudo_options_before_e(gate):
    gate.log_test(
        "`sudo -H -E`, `sudo -u root -E` and `sudo -n --preserve-env` must fail (review 40262498.3)"
    )
    for command in (
        "sudo -H -E node cli.cjs ops up",
        "sudo -u root -E node cli.cjs ops up",
        "sudo -s -E node cli.cjs ops up",
        "sudo -n --preserve-env node cli.cjs ops up",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "bad.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(1, result, "`%s` must fail" % command)
    gate.log_pass("options between sudo and -E no longer hide it")


def test_sudo_options_without_e_pass(gate):
    gate.log_test("CONTROL: `sudo -H`, `sudo -u root cmd -E` and `sudo -n true` pass")
    for command in (
        "sudo -H node cli.cjs ops up",
        "sudo -u root node cli.cjs ops up -E",
        "sudo -n true",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "ok.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(0, result, "`%s` must pass" % command)
    gate.log_pass("sudo options without -E stay silent")


def test_flags_sudo_e_kept_in_a_variable(gate):
    gate.log_test('`RUN="sudo -E ..."` must fail: the variable is run later')
    for command in (
        'RUN="sudo -E env PATH=$PATH"; $RUN go test ./...',
        "RUN='sudo -n -E'; $RUN go test ./...",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "bad.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(1, result, "`%s` must fail" % command)
    for command in (
        'RUN="sudo --preserve-env=CI,HOME"; $RUN go test ./...',
        'echo "the runner ignores sudo -E"',
    ):
        with harness.temp_dir() as d:
            _write_run(d / "ok.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(0, result, "`%s` must pass" % command)
    gate.log_pass(
        "sudo -E behind a quoted assignment is found, a list of names and a mention are not"
    )


def test_flags_sudo_e_behind_a_word_that_runs_it(gate):
    gate.log_test("`time sudo -E`, `env A=b sudo -E` and the like must fail, in a variable too")
    for command in (
        'RUN="time sudo -E go test ./..."; $RUN',
        'RUN="env sudo -E go test ./..."; $RUN',
        "RUN='env -i CI=true sudo -E go test ./...'; $RUN",
        "time sudo -E go test ./...",
        "timeout -k 5 60s sudo -E go test ./...",
        "CI=true sudo -E go test ./...",
        "if ! sudo -E go test ./...; then exit 1; fi",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "bad.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(1, result, "`%s` must fail" % command)
    for command in (
        'RUN="time sudo env CI=true go test ./..."; $RUN',
        "time sudo -n go test ./...",
        'NOTE="for the time being sudo -E is ignored"',
        "timeout 60 sudo env CI=true grep -E x y",
    ):
        with harness.temp_dir() as d:
            _write_run(d / "ok.yml", command)
            result = workflow_rule.run_check(gate, d, ci=True)
            gate.assert_exit(0, result, "`%s` must pass" % command)
    gate.log_pass("a word before sudo hides nothing, and a mention stays allowed")

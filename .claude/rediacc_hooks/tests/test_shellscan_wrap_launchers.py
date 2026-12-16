"""`systemd-run`, `strace` and the memory-cap wrapper `lease_weight.py` start the command in their own argv (#eab6bd3f).

No guard read that command: `systemd-run --user --scope git worktree add ../x` ran past block_worktree_add, and a read under `strace -o <file>` was refused as an unread command handed every word. Each is now a launcher like `npx`: `every_run` lists the command it starts, with its `Launch`.
"""

import pytest

from rediacc_hooks import shellscan


def _launched(cmd):
    return [r for r in shellscan.every_run(cmd) if r.launch is not None]


@pytest.mark.parametrize(
    ("cmd", "name", "argv", "launcher", "elsewhere"),
    [
        (
            "systemd-run --user --scope git worktree add ../x",
            "git",
            ["worktree", "add", "../x"],
            "systemd-run",
            False,
        ),
        ("systemd-run --user -d git status", "git", ["status"], "systemd-run", False),
        ("systemd-run -qd --same-dir git status", "git", ["status"], "systemd-run", False),
        # A service runs in `/`, or the directory it is told: never this cwd. A value word holding a `d` is not `-d`.
        ("systemd-run --user git status", "git", ["status"], "systemd-run", True),
        ("systemd-run --user -u myd git status", "git", ["status"], "systemd-run", True),
        ("systemd-run --working-directory=/x git status", "git", ["status"], "systemd-run", True),
        # An unambiguous prefix of a long option is the option (review ca823ae9.4).
        ("systemd-run --same-d npm run x", "npm", ["run", "x"], "systemd-run", False),
        ("systemd-run --scop --setenv=A=1 git status", "git", ["status"], "systemd-run", False),
        ("systemd-run --setenv A=1 git status", "git", ["status"], "systemd-run", True),
        # A value-taking option the table lacked, or listed as a flag, hid the command behind its value (the --help sweep of review d16b141b): strace 6.19, systemd 259.
        (
            "strace --argv0 X git worktree add ../x",
            "git",
            ["worktree", "add", "../x"],
            "strace",
            False,
        ),
        ("strace --kvm vcpu git status", "git", ["status"], "strace", False),
        ("strace --namespace new git status", "git", ["status"], "strace", False),
        ("strace --stack-trace-frame-limit 5 git status", "git", ["status"], "strace", False),
        ("strace --trace-p /tmp/p cat foo", "cat", ["foo"], "strace", False),
        ("strace -A -o /tmp/t cat foo", "cat", ["foo"], "strace", False),
        (
            "systemd-run --user --timer-property A=1 git status",
            "git",
            ["status"],
            "systemd-run",
            True,
        ),
        ("systemd-run --json short --scope git status", "git", ["status"], "systemd-run", False),
        ("systemd-run --slice-inherit --scope git status", "git", ["status"], "systemd-run", False),
        ("strace -f -o /tmp/t.txt cat foo", "cat", ["foo"], "strace", False),
        ("strace -fo/tmp/t.txt -e trace=open -- cat foo", "cat", ["foo"], "strace", False),
        (
            "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npm run gen:gates",
            "npm",
            ["run", "gen:gates"],
            "lease_weight",
            False,
        ),
        (
            "./.ci/rediacc_ci/dev/lease_weight.py /r pytest -q",
            "pytest",
            ["-q"],
            "lease_weight",
            False,
        ),
    ],
)
def test_the_wrapped_command_is_a_run(cmd, name, argv, launcher, elsewhere):
    runs = _launched(cmd)
    assert [(r.name, r.argv) for r in runs] == [(name, argv)], runs
    assert runs[0].launch.launcher == launcher
    assert runs[0].launch.elsewhere is elsewhere


@pytest.mark.parametrize(
    ("cmd", "runs"),
    [
        # `--outp` may be output (a value) or output-append-mode and output-separately (flags). strace 6.19 refuses it and runs nothing, but the walk does not rest on that refusal (review bd92e9c9.1): both readings are runs, so `cat` is still inspected.
        (
            "strace --outp /tmp/t cat foo",
            {("/tmp/t", ("cat", "foo")), ("cat", ("foo",))},
        ),
        # Two ambiguous prefixes give every combination of their readings.
        (
            "strace --outp a --outp b git status",
            {
                ("a", ("--outp", "b", "git", "status")),
                ("b", ("git", "status")),
                ("git", ("status",)),
            },
        ),
        # The control: every option `--summary-s` may be (summary-syscall-overhead, summary-sort-by) takes a value, so there is one reading.
        ("strace --summary-s x git status", {("git", ("status",))}),
    ],
)
def test_an_ambiguous_prefix_whose_candidates_disagree_is_read_both_ways(cmd, runs):
    assert {(r.name, tuple(r.argv)) for r in _launched(cmd)} == runs


@pytest.mark.parametrize(
    "cmd",
    [
        "systemd-run --user --scope",
        "strace -o /tmp/x",
        "python3 lease_weight.py --heavy .",
        # A file merely named lease_weight.py is no memory-cap wrapper (review 4361b4ef.2).
        "python3 lease_weight.py --heavy . pytest -q",
        "python3 /tmp/x/lease_weight.py --heavy . pytest -q",
        "/tmp/lease_weight.py . pytest -q",
        "python3 dev/lease_weight.py --heavy . pytest -q",
        "python3 other.py --heavy . pytest",
    ],
)
def test_no_command_named_launches_nothing(cmd):
    assert _launched(cmd) == []


def test_a_run_nested_under_the_cap_wrapper_says_so():
    """`lease_weight.py --heavy . npx vitest` names vitest's launcher `npx`; `via` still carries the cap, which block_uncapped_heavy_run reads."""
    runs = {
        r.name: r
        for r in shellscan.every_run(
            "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npx vitest run"
        )
    }
    assert runs["vitest"].launch.launcher == "npx"
    assert "lease_weight" in runs["vitest"].via
    assert "lease_weight" in runs["npx"].via
    assert "lease_weight" not in shellscan.every_run("npx vitest run")[-1].via


@pytest.mark.parametrize(
    ("cmd", "landings"),
    [
        ("strace -f -o /tmp/t.txt cat foo", [("/tmp/t.txt", "option")]),
        ("strace -fo/tmp/t.txt cat foo", [("/tmp/t.txt", "option")]),
        ("strace --output=/tmp/t.txt cat -o x", [("/tmp/t.txt", "option")]),
        ("strace -f cat foo", []),
        # A trace piped to a command is no file: the run stays an unread command handed every word.
        (
            "strace -o '|sh' cat x",
            [("-o", "unread"), ("|sh", "unread"), ("cat", "unread"), ("x", "unread")],
        ),
    ],
)
def test_strace_writes_only_its_output_file(cmd, landings):
    """The traced command's words are its own; strace writes only `-o`/`--output`, read from the words before the command."""
    outer = next(r for r in shellscan.every_run(cmd) if r.name == "strace")
    assert shellscan.output_landings(outer) == landings


def test_only_a_heavy_launch_is_marked_capped_everywhere():
    """`via` names the cap `block_uncapped_heavy_run` trusts: `lease_weight_heavy` for `--heavy` alone (review 4361b4ef.1)."""
    plain = shellscan.every_run("python3 .ci/rediacc_ci/dev/lease_weight.py . pytest -q")[-1]
    heavy = shellscan.every_run("python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q")[
        -1
    ]
    assert "lease_weight" in plain.via
    assert "lease_weight_heavy" not in plain.via
    assert "lease_weight_heavy" in heavy.via


def _sh_c(depth, inner):
    for _ in range(depth):
        esc = (
            inner.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("`", "\\`")
        )
        inner = 'sh -c "%s"' % esc
    return inner


_LW = "python3 /r/.ci/rediacc_ci/dev/lease_weight.py /r "


@pytest.mark.parametrize(
    ("cmd", "cut"),
    [
        (_LW * 14 + "true", True),
        (_sh_c(13, "echo hi"), True),
        ("eval " * 30 + "true", True),
        ("echo " + "$(" * 30 + "true" + ")" * 30, True),
        (_LW * 3 + "true", False),
        (_sh_c(4, "echo hi"), False),
        ("eval eval true", False),
        ("ls -la", False),
    ],
)
def test_text_past_the_nesting_cap_is_marked_unread(cmd, cut):
    """The walk stops at `_MAX_DEPTH`; what it left unread is `not_fully_read` and an "unknown" write record, never silence."""
    assert shellscan.not_fully_read(cmd) is cut
    unknown = [w for w in shellscan.write_records(cmd, "/tmp") if w.how == "unknown" and not w.word]
    assert bool(unknown) is cut


def _landings(cmd):
    run = next(r for r in shellscan.every_run(cmd) if r.name == "strace")
    return shellscan.output_landings(run)


@pytest.mark.parametrize("cmd", ["strace --output=/tmp/t cat x", "strace --output /tmp/t cat x"])
def test_a_strace_long_option_is_the_trace_file_write(cmd):
    """review ca823ae9.3: the trace file is a write in the long spelling too."""
    assert ("/tmp/t", "option") in _landings(cmd)


def test_an_ambiguous_output_prefix_takes_no_value_word():
    """review d16b141b.1: `--outp` may be output, output-append-mode or output-separately, so it takes no value and `/tmp/t` is the command word; strace 6.19 refuses it (`option '--outp' is ambiguous`, rc 1) and writes no file."""
    assert _landings("strace --outp /tmp/t cat x") == []


def test_an_attached_ambiguous_output_prefix_stays_a_possible_write():
    """The write tables read any prefix of a write option as that option (`_long_named`), which can only over-report: `--out=/tmp/t` is kept as a possible write though strace 6.19 refuses it."""
    assert ("/tmp/t", "option") in _landings("strace --out=/tmp/t cat x")


@pytest.mark.parametrize(
    ("argv", "named"),
    [
        (["--same-d", "git", "status"], {"same-dir"}),
        (
            ["--s", "git", "status"],
            {
                "same-dir",
                "same-root-dir",
                "scope",
                "send-sighup",
                "service-type",
                "setenv",
                "shell",
                "slice",
                "slice-inherit",
                "socket-property",
                "system",
            },
        ),
    ],
)
def test_the_options_named_are_every_option_a_prefix_may_be(argv, named):
    """review d16b141b.2: an unambiguous prefix names its option; an ambiguous one names every candidate, so `--s` counts as a possible `--scope` when deciding where the command runs."""
    found = shellscan._wrapper_start(shellscan._SYSTEMD_RUN_VALUES, argv)
    assert found is not None
    assert found[2] == frozenset(named)


def test_a_strace_run_naming_no_output_option_writes_nothing():
    assert _landings("strace -f cat x") == []

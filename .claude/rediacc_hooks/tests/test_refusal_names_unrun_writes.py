"""A pre-bash refusal names every file-writing clause of the command that it stopped (worklist #04719605, PR-TASK a43284ad).

WHAT HAPPENED, 2026-12-16. A writer ran one compound command: a heredoc that wrote a test file, then a bare `npx vitest run`. `block_uncapped_heavy_run` refused the whole command over the vitest run, so the heredoc never ran either. The refusal said nothing about the write, and the writer learned of it only when vitest found no test files. The commit-message guards already opened with "BLOCKED: nothing in this command ran, including `printf > m`" (`shellscan.V_SPLIT`), but only for the one clause they judged.

THE FIX. `hookio.Event.result` adds `shellscan.unrun_writes_preamble` to every refusal of a Bash event, so every guard on every chain names the redirects (a heredoc's included), `tee`, `cp`, `mv` and in-place edits that did not run. A refusal that already names a clause is not given it twice.
"""

from __future__ import annotations

import json

import pytest

from rediacc_hooks import dispatch, hookio, shellscan

NEEDLE = "nothing in this command ran"
PANE = "user.slice/user-1000.slice/user@1000.service/app.slice/tmux-spawn-1.scope"


@pytest.fixture
def world(tmp_path):
    """A scratch project and an uncapped-pane probe where a cap can be made, so a heavy run is refused (test-block_uncapped_heavy_run.py's `uncapped` world)."""
    root = tmp_path / "proj"
    (root / ".git").mkdir(parents=True)
    (root / ".ci" / "rediacc_ci" / "dev").mkdir(parents=True)
    (root / ".ci" / "rediacc_ci" / "dev" / "lease_weight.py").write_text("")
    (root / "packages" / "cli").mkdir(parents=True)
    probe = tmp_path / "uncapped"
    (probe / "sys-fs-cgroup" / PANE).mkdir(parents=True)
    (probe / "sys-fs-cgroup" / PANE / "memory.max").write_text("max\n")
    (probe / "proc-self-cgroup").write_text("0::/%s\n" % PANE)
    (probe / "available").write_text("")
    return root, probe


def heavy(world, command):
    root, probe = world
    payload = {
        "tool_name": "Bash",
        "cwd": str(root),
        "tool_input": {"command": command},
        "rediacc_cap_probe": str(probe),
    }
    return dispatch.run_one(
        "block_uncapped_heavy_run",
        json.dumps(payload),
        cwd=str(root),
        env={"CLAUDE_PROJECT_DIR": str(root), "PATH": "/usr/bin:/bin"},
    )


HEREDOC = "cat > packages/cli/x.test.ts <<'EOF'\nimport { it } from 'vitest';\nEOF\nnpx vitest run"


@pytest.mark.parametrize(
    ("command", "labels"),
    [
        (HEREDOC, ["cat > packages/cli/x.test.ts"]),
        ("printf 'x' > a.txt && vitest run", ["printf > a.txt"]),
        ("echo x | tee b.txt c.txt; npx vitest run", ["tee b.txt c.txt"]),
        (
            "cp a.txt d.txt && mv d.txt e.txt && npx vitest run",
            ["cp a.txt d.txt", "mv d.txt e.txt"],
        ),
        (
            "echo x >> log.txt; sed -i s/a/b/ f.txt; vitest run",
            ["echo >> log.txt", "sed -i s/a/b/ f.txt"],
        ),
    ],
)
def test_heavy_refusal_names_each_unrun_write(world, command, labels):
    rc, _out, err = heavy(world, command)
    assert rc == hookio.DENY, err
    assert err.startswith("BLOCKED: %s, including `%s`." % (NEEDLE, labels[0])), err
    for label in labels:
        assert "`%s`" % label in err, (label, err)
    # The guard's own refusal still follows.
    assert "is a heavy run" in err


def test_a_refusal_with_no_write_has_no_preamble(world):
    rc, _out, err = heavy(world, "cd packages/cli && npx vitest run src/x.test.ts")
    assert rc == hookio.DENY
    assert NEEDLE not in err
    assert err.startswith("BLOCKED: `npx vitest run src/x.test.ts` is a heavy run"), err


def test_a_one_clause_command_is_its_own_write(tmp_path):
    """`sudo cp renet /usr/local/bin/renet` refused by block_binary_deploy: the write is the refused clause, already named."""
    ev = _event("sudo -u root cp renet /usr/local/bin/renet", tmp_path)
    ev.warn("BLOCKED: do not deploy binaries by hand.")
    assert ev.result(hookio.DENY)[2] == "BLOCKED: do not deploy binaries by hand.\n"


def test_a_write_to_dev_null_or_a_descriptor_is_no_write(world):
    rc, _out, err = heavy(world, "echo x >/dev/null 2>&1; npx vitest run")
    assert rc == hookio.DENY
    assert NEEDLE not in err


def _event(command, cwd):
    return hookio.Event(
        json.dumps({"tool_input": {"command": command}, "cwd": str(cwd)}), cwd=str(cwd)
    )


def test_every_guard_gets_it_through_event_result(tmp_path):
    """The shared refusal path: any refusal of a Bash event, whichever guard wrote it."""
    ev = _event("printf x > m.txt; git push --force", tmp_path)
    ev.warn("BLOCKED: some other guard's refusal.")
    rc, _out, err = ev.result(hookio.DENY)
    assert rc == hookio.DENY
    assert err.startswith("BLOCKED: %s, including `printf > m.txt`." % NEEDLE), err
    assert err.rstrip().endswith("BLOCKED: some other guard's refusal."), err


def test_an_allow_is_untouched(tmp_path):
    ev = _event("printf x > m.txt; ls", tmp_path)
    ev.warn("a note")
    assert ev.result(hookio.ALLOW) == (hookio.ALLOW, "", "a note\n")


def test_an_event_with_no_command_is_untouched(tmp_path):
    ev = hookio.Event(json.dumps({"tool_input": {"file_path": "x"}}), cwd=str(tmp_path))
    ev.warn("BLOCKED: edit refused.")
    assert ev.result(hookio.DENY)[2] == "BLOCKED: edit refused.\n"


def test_a_clause_the_guard_already_named_is_not_named_twice(tmp_path):
    ev = _event("printf x > m; cp m n; git commit -F m", tmp_path)
    split = shellscan.split_refusal(
        shellscan.earlier_mutators("printf x > m; git commit -F m", "git commit"),
        "git commit",
        "the message file",
    )
    ev.warn_raw(split)
    ev.warn("BLOCKED: stale message.")
    err = ev.result(hookio.DENY)[2]
    assert err.startswith(split), err
    assert err.count(NEEDLE) == 1, err
    assert err.count("`printf > m`") == split.count("`printf > m`"), err
    assert "did not run either: `cp m n`." in err, err
    assert err.endswith("BLOCKED: stale message.\n"), err


def test_a_preamble_failure_never_turns_a_refusal_into_an_allow(tmp_path, monkeypatch):
    def boom(*_a, **_k):
        raise RecursionError("walk failed")

    monkeypatch.setattr(shellscan, "unrun_writes_preamble", boom)
    ev = _event("printf x > m.txt; git push --force", tmp_path)
    ev.warn("BLOCKED: refused.")
    assert ev.result(hookio.DENY) == (hookio.DENY, "", "BLOCKED: refused.\n")


def test_helper_labels_in_execution_order(tmp_path):
    got = shellscan.unrun_write_labels(
        shellscan.write_records("cp a b; echo x > c; tee d < c; ls", str(tmp_path))
    )
    assert got == ["cp a b", "echo > c", "tee d"]


def test_a_fed_word_is_named_in_the_label(tmp_path):
    got = shellscan.unrun_write_labels(
        shellscan.write_records("echo notes.md | xargs truncate -s 0", str(tmp_path))
    )
    assert got == ["xargs truncate -s 0 <- echo notes.md"]


def test_a_redirect_is_named_once_as_typed(tmp_path):
    """`$S/pr.md` and the `/tmp/pb/pr.md` bash expands it to are one clause."""
    got = shellscan.unrun_write_labels(
        shellscan.write_records(
            "S=/tmp/pb; printf x > $S/pr.md; gh pr create -F $S/pr.md", str(tmp_path)
        )
    )
    assert got == ["printf > $S/pr.md"]

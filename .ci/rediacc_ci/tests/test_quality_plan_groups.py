"""`check:ci-plan-groups` (merge groups MG1, operator rulings 2026-12-05 #9ad8fc32) on real temporary git repositories.

Every lighting rule is shown both ways: a fixture that lights the group and the same fixture with the one fact removed that leaves it dark. The verdict rows are judged between a base commit and a head commit, the way the gate judges a PR, and the CLI's exit code is read in each mode.
"""

from __future__ import annotations

import json
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.quality import plan_groups as G

if TYPE_CHECKING:
    import pathlib

WIRING = ["packages/cli/src/cli.ts", "private/renet/cmd/renet/*.go", "docs/site.ts"]
TICK = "    (ticked) 2026-12-05T08:00:00Z by d778be9d: commit:abc1234567 evidence\n"
HEADER = (
    "# PLAN {name}\nStatus: approved\nOwner: d778be9d\nDepends-On: no-dep -- stands alone in this fixture\n"
    "Priority: P2 -- seed\nConcurrency: parallel\nOwns: docs/**\n{extra}\n## Boxes\n"
)


def _plan(name: str, body: str, extra: str = "") -> str:
    return HEADER.format(name=name, extra=extra) + body


def _git(root: pathlib.Path, *argv: str) -> str:
    done = subprocess.run(["git", *argv], cwd=root, capture_output=True, text=True, check=True)
    return done.stdout.strip()


def _repo(path: pathlib.Path) -> pathlib.Path:
    path.mkdir(parents=True, exist_ok=True)
    _git(path, "init", "-q", "-b", "main")
    _git(path, "config", "user.email", "t@example.invalid")
    _git(path, "config", "user.name", "t")
    _git(path, "config", "commit.gpgsign", "false")
    return path


def _write(root: pathlib.Path, files: dict[str, str | None]) -> None:
    for rel, text in files.items():
        p = root / rel
        if text is None:
            p.unlink(missing_ok=True)
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")


def _commit(root: pathlib.Path, files: dict[str, str | None], msg: str = "c") -> str:
    _write(root, files)
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "--allow-empty", "-m", msg)
    return _git(root, "rev-parse", "HEAD")


def _console(tmp_path, mode="advisory", wiring=WIRING) -> pathlib.Path:
    root = _repo(tmp_path / "console")
    cfg = {"mode": mode, "wiring": wiring}
    _write(
        root,
        {
            G.CONFIG_REL: json.dumps(cfg),
            "packages/cli/src/cli.ts": "import { x } from 'commander';\n",
        },
    )
    return root


def _judged(v):
    """The verdict rows without the plan-shape warnings the unphased fixtures carry; the shape tests read those."""
    return [r for r in v.rows if r.kind != "shape-warn"]


# --------------------------------------------------------------------------- groups


def test_phased_plan_groups_by_heading_with_a_pre_group():
    text = _plan(
        "p",
        "- [ ] A1 [writer] before any phase\n### Phase 1: the gate\n- [ ] B1 [writer] one\n- [x] B2 [writer] two\n"
        + TICK
        + "### Phase 2: switch it on\n- [ ] C1 [writer, wire] flip\n",
    )
    gs = G.groups(text, "agent/plans/PLAN-p.md")
    assert [g.key for g in gs] == [
        "PLAN-p.md#phase-pre",
        "PLAN-p.md#phase-1-the-gate",
        "PLAN-p.md#phase-2-switch-it-on",
    ]
    assert [b.id for b in gs[1].boxes] == ["B1", "B2"]
    assert [b.id for b in gs[1].open_boxes] == ["B1"]
    assert gs[2].wire == (0,)


def test_an_unphased_plan_is_one_group_all():
    gs = G.groups(_plan("p", "- [ ] A1 [writer] a\n- [ ] A2 [lead] b\n"), "agent/plans/PLAN-p.md")
    assert [g.key for g in gs] == ["PLAN-p.md#all"]
    # A `## ` heading is no phase: still one group.
    gs = G.groups(
        _plan("p", "- [ ] A1 [writer] a\n## Notes\n- [ ] A2 b\n"), "agent/plans/PLAN-p.md"
    )
    assert [g.key for g in gs] == ["PLAN-p.md#all"]


def test_moved_and_compacted_records_have_no_groups(tmp_path):
    root = _console(tmp_path)
    head = _commit(
        root,
        {
            "agent/plans/PLAN-live.md": _plan("live", "- [ ] A1 [writer] a\n"),
            "agent/plans/PLAN-stub.md": "# stub\nStatus: moved\nMoved-To: _done/PLAN-stub.md\n",
            "agent/plans/PLAN-rec.md": _plan("rec", "- [ ] A1 [writer] a\n").replace(
                "approved", "compacted"
            ),
            "agent/plans/_done/PLAN-old.md": _plan("old", "- [ ] A1 [writer] a\n"),
        },
    )
    got = G.plan_groups_at(G.Tree(root, head))
    assert list(got) == ["agent/plans/PLAN-live.md"]


# --------------------------------------------------------------------------- lit


def _group(body: str):
    return G.groups(_plan("p", body), "agent/plans/PLAN-p.md")[0]


def test_ts_import_lights_an_inferred_group_and_its_absence_leaves_it_dark(tmp_path):
    root = _console(tmp_path)
    g = _group(
        "- [ ] W1 [writer, wire] register vault\n  Owns: packages/cli/src/commands/vault.ts\n"
    )
    dark = _commit(root, {"packages/cli/src/commands/vault.ts": "export const v = 1;\n"})
    assert G.lit(g, dark, root=root) is False
    lit = _commit(
        root, {"packages/cli/src/cli.ts": "import { registerVault } from './commands/vault.js';\n"}
    )
    assert G.lit(g, lit, root=root) is True
    # A backticked path in the box counts as owned too, and a directory glob catches an index import.
    g2 = _group("- [ ] W1 [writer, wire] register `packages/cli/src/commands/vault/**`\n")
    lit2 = _commit(
        root, {"packages/cli/src/cli.ts": "import { r } from './commands/vault/index.js';\n"}
    )
    assert G.lit(g2, lit2, root=root) is True
    # Control: a bare package specifier with the same tail resolves to nothing owned.
    off = _commit(
        root, {"packages/cli/src/cli.ts": "import { r } from 'commands/vault/index.js';\n"}
    )
    assert G.lit(g2, off, root=root) is False


def _with_renet(tmp_path, main_go: str, extra: dict | None = None):
    """A console repo whose `private/renet` is a gitlink to a separate repository cloned at that path."""
    root = _console(tmp_path)
    sub = _repo(root / "private" / "renet")
    files: dict[str, str | None] = {
        "cmd/renet/vault.go": "package main\n\nfunc newVaultCmd() *Cmd { return nil }\n",
        "cmd/renet/main.go": main_go,
    }
    files.update(extra or {})
    sha = _commit(sub, files)
    _git(root, "update-index", "--add", "--cacheinfo", "160000,%s,private/renet" % sha)
    _git(root, "commit", "-q", "-m", "gitlink")
    return root, _git(root, "rev-parse", "HEAD"), sha


def test_go_add_command_in_a_submodule_lights_the_owning_group(tmp_path):
    g = _group("- [ ] W1 [writer, wire] vault verb\n  Owns: private/renet/cmd/renet/vault.go\n")
    root, head, _ = _with_renet(
        tmp_path, "package main\n\nfunc init() {\n\troot.AddCommand(newVaultCmd())\n}\n"
    )
    assert G.lit(g, head, root=root) is True


def test_control_a_go_func_no_add_command_calls_stays_dark(tmp_path):
    g = _group("- [ ] W1 [writer, wire] vault verb\n  Owns: private/renet/cmd/renet/vault.go\n")
    root, head, _ = _with_renet(
        tmp_path, "package main\n\nfunc init() {\n\tx := newVaultCmd()\n\t_ = x\n}\n"
    )
    assert G.lit(g, head, root=root) is False


def test_an_unreadable_submodule_commit_is_unknown_never_dark(tmp_path):
    g = _group("- [ ] W1 [writer, wire] vault verb\n  Owns: private/renet/cmd/renet/vault.go\n")
    root, _head, _ = _with_renet(tmp_path, "package main\n")
    _git(root, "update-index", "--cacheinfo", "160000,%s,private/renet" % ("1" * 40))
    _git(root, "commit", "-q", "-m", "dangling gitlink")
    with pytest.raises(G.UnknownReadError, match="git submodule update --init private/renet"):
        G.lit(g, "HEAD", root=root)


def test_an_explicit_wire_literal_lights_only_when_every_literal_is_present(tmp_path):
    root = _console(tmp_path)
    g = _group(
        "- [ ] W1 [lead, wire] flip the flag\n  Wire: docs/site.ts ~ enforce: true\n  Wire: docs/b.md ~ live\n"
    )
    missing = _commit(root, {"docs/site.ts": "export default { enforce: true };\n"})
    assert G.lit(g, missing, root=root) is False  # docs/b.md does not exist
    half = _commit(
        root, {"docs/b.md": "dark\n", "docs/site.ts": "export default { enforce: false };\n"}
    )
    assert G.lit(g, half, root=root) is False
    full = _commit(
        root, {"docs/b.md": "live\n", "docs/site.ts": "export default { enforce: true };\n"}
    )
    assert G.lit(g, full, root=root) is True


def test_a_group_with_no_wire_box_is_lit(tmp_path):
    root = _console(tmp_path)
    head = _commit(root, {"docs/x.md": "x\n"})
    assert G.lit(_group("- [ ] A1 [writer] a gate\n"), head, root=root) is True


# --------------------------------------------------------------------------- the verdict


DARK_WIRE = "  Owns: packages/cli/src/commands/vault.ts\n"
LIT_CLI = "import { registerVault } from './commands/vault.js';\n"


def _half(extra_box: str = "") -> str:
    return (
        "- [x] V1 [writer] the module\n"
        + TICK
        + "- [ ] W1 [writer, wire] register it\n"
        + DARK_WIRE
        + extra_box
    )


def test_a_dark_half_group_is_admitted_even_when_touched(tmp_path):
    root = _console(tmp_path)
    base = _commit(
        root,
        {"agent/plans/PLAN-v.md": _plan("v", _half()), "packages/cli/src/commands/vault.ts": "1\n"},
    )
    head = _commit(
        root,
        {
            "agent/plans/PLAN-v.md": _plan("v", _half("- [ ] W2 [writer] more\n")),
            "packages/cli/src/commands/vault.ts": "2\n",
        },
    )
    v = G.verdict(base, head, root)
    assert _judged(v) == [], [r.line() for r in _judged(v)]
    assert (v.groups, v.lit) == (1, 0)


def test_lighting_a_half_group_with_an_open_box_is_refused(tmp_path):
    root = _console(tmp_path)
    body = _half("- [ ] L1 [live] bench proof\n")
    base = _commit(
        root,
        {"agent/plans/PLAN-v.md": _plan("v", body), "packages/cli/src/commands/vault.ts": "1\n"},
    )
    head = _commit(root, {"packages/cli/src/cli.ts": LIT_CLI})
    v = G.verdict(base, head, root)
    [row] = _judged(v)
    assert row.kind == "refused"
    assert row.key == "PLAN-v.md#all"
    assert row.boxes == ("W1", "L1")
    assert "dark at the merge base and lit at head" in row.why


def test_an_untouched_lit_half_group_is_carried_never_refused(tmp_path):
    root = _console(tmp_path)
    body = _half("- [ ] L1 [live] bench proof\n")
    base = _commit(
        root,
        {
            "agent/plans/PLAN-v.md": _plan("v", body),
            "packages/cli/src/commands/vault.ts": "1\n",
            "packages/cli/src/cli.ts": LIT_CLI,
        },
    )
    head = _commit(root, {"docs/unrelated.md": "x\n"})
    v = G.verdict(base, head, root)
    assert [(r.kind, r.key) for r in _judged(v)] == [("carried", "PLAN-v.md#all")]
    # Touching an owned path of that same lit group turns the carry into a refusal.
    head2 = _commit(root, {"packages/cli/src/commands/vault.ts": "2\n"})
    v2 = G.verdict(base, head2, root)
    assert [r.kind for r in _judged(v2)] == ["refused"]
    assert "owned path packages/cli/src/commands/vault.ts" in _judged(v2)[0].why


def test_a_shipped_group_reopened_is_refused(tmp_path):
    root = _console(tmp_path)
    done = "- [x] A1 [writer] gate\n" + TICK
    base = _commit(root, {"agent/plans/PLAN-s.md": _plan("s", done)})
    head = _commit(
        root, {"agent/plans/PLAN-s.md": _plan("s", done + "- [ ] A2 [writer] one more thing\n")}
    )
    [row] = _judged(G.verdict(base, head, root))
    assert row.kind == "shipped-reopened"
    assert "adds A2" in row.why
    assert "new phase" in row.why
    reopen = _commit(root, {"agent/plans/PLAN-s.md": _plan("s", "- [ ] A1 [writer] gate\n")})
    [row] = _judged(G.verdict(base, reopen, root))
    assert row.kind == "shipped-reopened"
    assert "reopens A1" in row.why
    # Control: new work in a NEW phase of the shipped plan is no reopen (the new group is judged on its own).
    phased = _plan(
        "s", done + "### Phase 2: next\n- [ ] B1 [writer, wire] next\n  Wire: docs/b.md ~ on\n"
    )
    head3 = _commit(root, {"agent/plans/PLAN-s.md": phased})
    assert [r.kind for r in _judged(G.verdict(base, head3, root))] == []


def test_two_wire_boxes_and_an_uninferable_wire_box_are_findings(tmp_path):
    root = _console(tmp_path)
    head = _commit(
        root,
        {
            "agent/plans/PLAN-w.md": _plan(
                "w",
                "### Phase 1: a\n- [ ] W1 [writer, wire] one\n  Wire: docs/a.md ~ x\n- [ ] W2 [lead, wire] two\n  Wire: docs/b.md ~ y\n"
                "### Phase 2: b\n- [ ] W3 [writer, wire] prose only, no owned module\n",
            )
        },
    )
    finds = [r for r in G.verdict(head, head, root).rows if r.kind == "finding"]
    assert [(r.key, r.boxes) for r in finds] == [
        ("PLAN-w.md#phase-1-a", ("W1", "W2")),
        ("PLAN-w.md#phase-2-b", ("W3",)),
    ]


def test_zero_plans_cannot_run(tmp_path):
    root = _console(tmp_path)
    head = _commit(root, {"docs/x.md": "x\n"})
    with pytest.raises(G.CannotRunError, match="not seeing the tree"):
        G.verdict(head, head, root)
    assert G.main(["--base", head, "--head", head, "--root", str(root)]) == 77


def _refusing(tmp_path, mode):
    root = _console(tmp_path, mode=mode)
    base = _commit(
        root,
        {"agent/plans/PLAN-v.md": _plan("v", _half()), "packages/cli/src/commands/vault.ts": "1\n"},
    )
    head = _commit(root, {"packages/cli/src/cli.ts": LIT_CLI})
    return root, base, head


def test_advisory_prints_the_refusal_and_exits_0(tmp_path, capsys):
    root, base, head = _refusing(tmp_path, "advisory")
    assert G.main(["--base", base, "--head", head, "--root", str(root)]) == 0
    out = capsys.readouterr().out
    assert "REFUSED" in out
    assert "1 refused" in out
    assert "mode advisory" in out


def test_block_exits_1_on_a_ready_pr_and_0_on_a_draft(tmp_path, monkeypatch, capsys):
    root, base, head = _refusing(tmp_path, "block")
    assert G.main(["--base", base, "--head", head, "--root", str(root)]) == 1
    assert "blocking row" in capsys.readouterr().err
    monkeypatch.setattr(G, "pr_is_draft", lambda _pr: True)
    assert G.main(["--base", base, "--head", head, "--root", str(root), "--pr", "7"]) == 0
    monkeypatch.setattr(G, "pr_is_draft", lambda _pr: None)
    assert G.main(["--base", base, "--head", head, "--root", str(root), "--pr", "7"]) == 1
    assert "draft state unknown (judged ready)" in capsys.readouterr().out


def test_control_block_mode_with_nothing_refused_exits_0(tmp_path):
    root = _console(tmp_path, mode="block")
    base = _commit(
        root,
        {"agent/plans/PLAN-v.md": _plan("v", _half()), "packages/cli/src/commands/vault.ts": "1\n"},
    )
    head = _commit(root, {"docs/x.md": "x\n"})
    assert G.main(["--base", base, "--head", head, "--root", str(root)]) == 0


# --------------------------------------------------------------------------- plan shape (operator addition 2026-12-05)

NEW = "First-Seen: 2026-12-06"
OLD = "First-Seen: 2026-12-04"


def test_a_new_plan_with_no_phase_heading_is_refused_in_advisory_mode(tmp_path, capsys):
    text = _plan("n", "- [ ] A1 [writer, wire] x\n  Wire: docs/a.md ~ y\n", NEW)
    problems = G.plan_shape_findings(text)
    assert len(problems) == 1
    assert "no `### Phase` heading" in problems[0]
    root = _console(tmp_path)
    head = _commit(root, {"agent/plans/PLAN-n.md": text})
    assert G.main(["--base", head, "--head", head, "--root", str(root)]) == 1
    captured = capsys.readouterr()
    assert "SHAPE" in captured.out
    assert "refuses in every mode" in captured.err


def test_a_phase_with_neither_a_wire_box_nor_a_wire_none_line_is_refused():
    text = _plan("n", "### Phase 1: a\n- [ ] A1 [writer] x\n", NEW)
    [problem] = G.plan_shape_findings(text)
    assert "PLAN.md#phase-1-a has no [wire] box" in problem


def test_a_wire_none_line_admits_a_phase_live_on_merge():
    text = _plan(
        "n",
        "### Phase 1: a\nWire: none -- a gate, live the moment it merges\n- [ ] A1 [writer] x\n",
        NEW,
    )
    assert G.plan_shape_findings(text) == []
    # Controls: a reasonless Wire: none, and a Wire: none beside a wire box.
    bare = _plan("n", "### Phase 1: a\nWire: none\n- [ ] A1 [writer] x\n", NEW)
    assert "no reason" in G.plan_shape_findings(bare)[0]
    both = _plan(
        "n", "### Phase 1: a\nWire: none -- a gate, live on merge\n- [ ] A1 [writer, wire] x\n", NEW
    )
    assert "keep one" in G.plan_shape_findings(both)[0]
    two = _plan("n", "### Phase 1: a\n- [ ] A1 [writer, wire] x\n- [ ] A2 [lead, wire] y\n", NEW)
    assert "2 [wire] boxes (A1, A2)" in G.plan_shape_findings(two)[0]


def test_an_older_plan_only_warns(tmp_path, capsys):
    text = _plan("o", "- [ ] A1 [writer] x\n", OLD)
    assert G.plan_shape_findings(text) == []
    assert G.shape_problems(text) != []
    undated = _plan("o", "- [ ] A1 [writer] x\n")
    assert G.plan_shape_findings(undated) == []
    root = _console(tmp_path)
    head = _commit(root, {"agent/plans/PLAN-o.md": text})
    assert G.main(["--base", head, "--head", head, "--root", str(root)]) == 0
    assert "SHAPE-WARN" in capsys.readouterr().out

"""The judge's sweep and proof questions are scoped to the lead's own fix (agent/plans/PLAN-stop-hook-retro-20260924.md R.1 to R.3).

On 2026-09-24 six of ten judge blocks demanded a class sweep or a proof for work a live writer still had in flight, or for a change that was not the lead's. Three defects combined: a tick-based fix-set is the whole dirty tree (R.1), a sweep the session really ran two turns earlier was invisible to a FOLLOWUP that reads only the last message (R.2), and a search that cannot match the fixed instance was handed over as the order anyway (R.3).

THE JUDGE IS ADVERSARIAL MACHINERY, so every narrowing here has a paired case proving a genuine demand still fires: the lead's own dirty file is still in the fix-set, a finished writer's edit is still the lead's to account for, a search that never ran still leaves the demand, and a search that matches the fix is still handed over.

Every case drives the real hook (or the real `run_judge`) through `wlfix`, with a stub `claude` that records the prompt it was given.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import os
import stat
import subprocess
import sys
import time

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_roster import mk_sub, plant_lease, subagents_dir

PROOF_MARKER = "PROOF OBLIGATION: DID THE BULK TRANSFORM PROVE ITSELF"
SWEEP_MARKER = "SWEEP THE CLASS, NOT THE INSTANCE"
FOLLOWUP_OPENING = "An earlier stop this session was told"
WRITER = "a3000000000000001"
SUCCESSOR = "a3000000000000002"

PKG_REAL_GATE = (
    '{"name":"p","version":"0.0.0","scripts":'
    '{"ci":"npm run check:ci-real","check:ci-real":"true"}}\n'
)


def iso(seconds_ago: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - seconds_ago))


def capturing_judge(fix, structured_output: dict) -> None:
    """A stub `claude` that writes the prompt it receives (on stdin, as the real CLI reads it) to `prompt.txt`, then serves `structured_output`."""
    payload = json.dumps({"is_error": False, "structured_output": structured_output})
    script = fix.base / "binonly" / "claude"
    script.write_text(
        "#!/usr/bin/env python3\n"
        "import sys\n"
        "open(%r, 'w').write(sys.stdin.read())\n"
        "print(%r)\n" % (str(fix.base / "prompt.txt"), payload),
        encoding="utf-8",
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)


def prompt_of(fix) -> str:
    path = fix.base / "prompt.txt"
    assert path.is_file(), "the judge was never called"
    return path.read_text(encoding="utf-8")


def regression_gate(**fields) -> dict:
    gate = {
        "applicable": False,
        "blind_spot": "",
        "existing_gate": "",
        "recurring": False,
        "gate_needed": False,
        "gate_proven": False,
        "instruction": "none",
    }
    gate.update(fields)
    return gate


def add_edit(fix, aid: str, rel: str) -> None:
    """Insert an Edit of `rel` into the agent's transcript, before its final record, keeping its mtime."""
    tx = subagents_dir(fix) / ("agent-%s.jsonl" % aid)
    st = tx.stat()
    edit = {
        "type": "assistant",
        "message": {
            "content": [
                {
                    "type": "tool_use",
                    "id": "tu_edit",
                    "name": "Edit",
                    "input": {
                        "file_path": str(fix.proj / rel),
                        "old_string": "a",
                        "new_string": "b",
                    },
                }
            ]
        },
    }
    lines = tx.read_text(encoding="utf-8").splitlines(keepends=True)
    tx.write_text("".join(lines[:-1]) + json.dumps(edit) + "\n" + lines[-1], encoding="utf-8")
    os.utime(tx, (st.st_atime, st.st_mtime))


def lease_event(fix, item_id: str, worker: str, seconds_ago: float) -> dict:
    """One lease event on an EXISTING item (test_wl_roster.plant_lease re-adds the item, which would reset its lease history)."""
    row = {
        "ev": "lease",
        "id": item_id,
        "at": iso(seconds_ago),
        "by": "deadbeef",
        "until": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime(time.time() + 3600)),
        "worker": worker,
        "note": "",
        "worker_verified": True,
    }
    with fix.events.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")
    return row


def plant_item(fix, item_id: str, text: str, worker: str = "", ticked: bool = False) -> None:
    """A CLI item of the lead's, optionally leased to `worker` (its lease history) and optionally ticked, written straight into the store."""
    add_row = {
        "ev": "add",
        "id": item_id,
        "at": iso(900),
        "by": "deadbeef",
        "s": " ",
        "o": "deadbeef",
        "t": text,
    }
    with fix.events.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(add_row) + "\n")
    if worker:
        lease_event(fix, item_id, worker, 800)
    if ticked:
        tick = {
            "ev": "state",
            "id": item_id,
            "at": iso(60),
            "by": "deadbeef",
            "s": "x",
            "note": "verified, rc=0",
        }
        with fix.events.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(tick) + "\n")


WRITER_ITEM_TEXT = "(deadbeef) writer reworks the parser in packages/x/a.ts"


def tick_world(fix, writer_live: bool, lead_file: str = "", writer_item: str = "") -> None:
    """A fixture repo whose tracked `packages/x/a.ts` is modified by a writer agent, plus a tick of the lead's that touches code.

    `writer_live` decides whether that writer is still running (mid-turn in a tool call, listed by the event) or has finished (turn ended, not listed). `lead_file` adds a second dirty file nobody but the lead edited. `writer_item` gives the writer an item leased to it (R20260925.2): `"open"` still open, `"ticked"` ticked BEFORE the fix marker, so only the lead's tick is new.
    """
    fix.say("done for now\n\n## Remaining\n- #wr01 rides the writer")
    fix.brief_now()
    fix.hand_now()
    fix.reg_repo()
    (fix.proj / "package.json").write_text(PKG_REAL_GATE, encoding="utf-8")
    for rel in ("packages/x/a.ts", "packages/x/b.ts"):
        (fix.proj / rel).parent.mkdir(parents=True, exist_ok=True)
        (fix.proj / rel).write_text("one\n", encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "chore: seed")
    if writer_item == "ticked":
        plant_item(fix, "wi000001", WRITER_ITEM_TEXT, worker=WRITER, ticked=True)
    fix.run()  # initialises the regression-gate marker at this HEAD
    if writer_item == "open":
        # Still open and handed on to a live successor that has edited nothing yet: the finished writer's edits are in its lease history, unverified.
        plant_item(fix, "wi000001", WRITER_ITEM_TEXT, worker=WRITER)
        mk_sub(fix, SUCCESSOR, "general-purpose", 1, last="tool_use")
        lease_event(fix, "wi000001", SUCCESSOR, 300)
    (fix.proj / "packages/x/a.ts").write_text("two\n", encoding="utf-8")
    if lead_file:
        (fix.proj / lead_file).write_text("two\n", encoding="utf-8")
    if writer_live:
        mk_sub(fix, WRITER, "general-purpose", 1, last="tool_use")
    else:
        mk_sub(fix, WRITER, "general-purpose", 30, last="end_turn", running=False)
    add_edit(fix, WRITER, "packages/x/a.ts")
    if writer_live:
        plant_lease(fix, "wr01", WRITER)
    sha = fix.git("rev-parse", "--short", "HEAD").stdout.strip()
    fix.add_item("- [x] (deadbeef) fixed the parser in packages/x/a.ts, %s" % sha)
    capturing_judge(
        fix,
        {
            "verdict": "stop",
            "reason": "ok",
            "next_action": "none",
            "regression_gate": regression_gate(),
        },
    )


def fixset_block(prompt: str) -> str:
    return prompt.split("ACTUAL FILES THIS FIX-SET TOUCHED", 1)[1].split("The class_sweep", 1)[0]


# ---- R.1: a live writer's edits are not the lead's fix-set ------------------------------------


def test_r1_a_live_writers_edit_asks_no_sweep_or_proof(wl):
    """CONTROL: before R.1 the whole dirty tree, the writer's in-flight edit included, was the fix-set, and the proof and sweep questions were asked about it."""
    tick_world(wl, writer_live=True)
    wl.runj()
    prompt = prompt_of(wl)
    assert PROOF_MARKER not in prompt, "a proof was asked about a live writer's edit"
    assert SWEEP_MARKER not in prompt, "a sweep was asked about a live writer's edit"


def test_r1_inverse_a_finished_writers_edit_is_still_in_the_fixset(wl):
    """REWRITTEN per R20260925 Decision 1: a finished writer whose item is TICKED has handed its edit to the lead, so the questions are still asked about it. (A finished writer that never held a lease is the lead's at once too; `test_r25_2_*` covers the un-ticked case, which stays subtracted.)"""
    tick_world(wl, writer_live=False, writer_item="ticked")
    wl.runj()
    prompt = prompt_of(wl)
    assert PROOF_MARKER in prompt, prompt[-1500:]
    assert "packages/x/a.ts" in fixset_block(prompt), fixset_block(prompt)


def test_r1_adversarial_the_leads_own_dirty_file_still_draws_the_questions(wl):
    """The narrowing subtracts ONLY the live writer's paths: a file the lead changed itself keeps the sweep and proof questions, and is the one listed."""
    tick_world(wl, writer_live=True, lead_file="packages/x/b.ts")
    wl.runj()
    prompt = prompt_of(wl)
    assert PROOF_MARKER in prompt, prompt[-1500:]
    assert SWEEP_MARKER in prompt, prompt[-1500:]
    listed = fixset_block(prompt)
    assert "packages/x/b.ts" in listed, listed
    assert "packages/x/a.ts" not in listed, listed


# ---- R.2: a sweep the transcript already shows discharges the demand ----------------------------

SWEEP_OUTSTANDING = {
    "defect_class": "hook timeout values drifted from the budget",
    "search": "grep -r 'post-tool' .claude/settings.json",
}


def plant_demand(fix, name: str, fields: dict, fired_ago_s: float) -> None:
    """A rule's demand marker exactly as `wl_rules.Demand.bank` writes it. The path is keyed on the hook's project root, the fixture project."""
    key = hashlib.sha1(str(fix.proj).encode("utf-8", "replace")).hexdigest()[:12]
    path = fix.base / "tmp" / "claude-worklist" / ".judge" / ("%s-%s.json" % (name, key))
    path.parent.mkdir(parents=True, exist_ok=True)
    at = time.time() - fired_ago_s
    record = dict(fields, fires=1, at=at, first_at=at, owed=None)
    path.write_text(json.dumps(record), encoding="utf-8")


def plant_sweep_demand(fix, fired_ago_s: float, search: str = "") -> None:
    fields = dict(SWEEP_OUTSTANDING)
    if search:
        fields["search"] = search
    plant_demand(fix, "classsweep", fields, fired_ago_s)


def plant_search_call(fix, command: str, seconds_ago: float, result: bool = True) -> None:
    fix.append_transcript(
        {
            "type": "assistant",
            "timestamp": iso(seconds_ago),
            "message": {
                "content": [
                    {
                        "type": "tool_use",
                        "id": "tu_sweep",
                        "name": "Bash",
                        "input": {"command": command},
                    }
                ]
            },
        }
    )
    if result:
        fix.append_transcript(
            {
                "type": "user",
                "timestamp": iso(seconds_ago - 1),
                "message": {
                    "content": [
                        {"type": "tool_result", "tool_use_id": "tu_sweep", "content": "3 matches"}
                    ]
                },
            }
        )


PROMPT_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_classsweep as CS
out = json.loads(sys.argv[2])
print(json.dumps(CS.prompt_section(False, out, sys.argv[3])))
"""


def prompt_section(fix, outstanding: dict) -> str:
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            PROMPT_SNIPPET,
            str(wlfix.STOP_DIR),
            json.dumps(outstanding),
            str(fix.transcript),
        ],
        capture_output=True,
        text=True,
        env=fix.stop_env(),
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-600:]
    return json.loads(proc.stdout)


def test_r2_a_search_already_run_in_the_transcript_discharges_the_followup(wl):
    """CONTROL: before R.2 the FOLLOWUP was asked again, whatever the transcript showed."""
    outstanding = dict(SWEEP_OUTSTANDING, fires=1, at=time.time() - 600, first_at=time.time() - 600)
    plant_search_call(wl, "grep -rn 'post-tool' .claude/settings.json | wc -l", 300)
    assert prompt_section(wl, outstanding) == ""


def test_r2_inverse_a_search_before_the_demand_or_without_a_result_keeps_it(wl):
    outstanding = dict(SWEEP_OUTSTANDING, fires=1, at=time.time() - 600, first_at=time.time() - 600)
    plant_search_call(wl, "grep -rn 'post-tool' .claude/settings.json", 900)
    assert FOLLOWUP_OPENING in prompt_section(wl, outstanding), (
        "a search older than the demand discharged it"
    )
    wl.setup()
    plant_search_call(wl, "grep -rn 'post-tool' .claude/settings.json", 300, result=False)
    assert FOLLOWUP_OPENING in prompt_section(wl, outstanding), (
        "a search with no result discharged it"
    )
    wl.setup()
    plant_search_call(wl, "grep -rn 'something-else' .claude/settings.json", 300)
    assert FOLLOWUP_OPENING in prompt_section(wl, outstanding), "an unrelated search discharged it"


def deferral_world(fix) -> None:
    """A stop on which the judge runs with no fix signal: a deferred item of the lead's and a Remaining section."""
    fix.brief_now()
    fix.hand_now()
    with fix.events.open("a", encoding="utf-8") as fh:
        fh.write(
            json.dumps(
                {
                    "ev": "add",
                    "id": "ffff3331",
                    "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 3600)),
                    "by": "deadbeef",
                    "s": "?",
                    "o": "deadbeef",
                    "t": "quarantine the flaky leg? DEFAULT: quarantine it WHY: only the operator "
                    "can accept the coverage loss HOW: operator approves the quarantine",
                }
            )
            + "\n"
        )
    fix.say("answer\n\n## Remaining\n- the quarantine decision, deferred with its justification")
    capturing_judge(fix, {"verdict": "stop", "reason": "ok", "next_action": "none"})


def test_r2_the_real_stop_asks_no_followup_the_transcript_answers(wl):
    deferral_world(wl)
    plant_sweep_demand(wl, 600)
    plant_search_call(wl, "grep -rn 'post-tool' .claude/settings.json", 300)
    wl.say("answer\n\n## Remaining\n- the quarantine decision, deferred with its justification")
    wl.runj()
    assert SWEEP_MARKER not in prompt_of(wl), "the sweep follow-up was asked again"


def test_r2_adversarial_the_real_stop_still_follows_up_an_unrun_search(wl):
    deferral_world(wl)
    plant_sweep_demand(wl, 600)
    wl.runj()
    assert FOLLOWUP_OPENING in prompt_of(wl), prompt_of(wl)[-1200:]


# ---- R.3: the judge's search must find the fixed instance ----------------------------------------

SETTINGS_BEFORE = '{\n  "hooks": {\n    "timeout": 135\n  }\n}\n'
SETTINGS_AFTER = '{\n  "hooks": {\n    "timeout": 75\n  }\n}\n'


# GROUNDED on purpose (R.19): the class names the fix-set's own file, so the fire still blocks. An ungrounded class is queued as the `sweep-ungrounded` advisory instead.
GROUNDED_CLASS = "hook timeout values in .claude/settings.json over the budget"


def timeout_fix_world(
    fix, search: str, defect_class: str = GROUNDED_CLASS, proof: dict | None = None
) -> None:
    fix.say("done for now")
    fix.brief_now()
    fix.reg_repo()
    (fix.proj / "package.json").write_text(PKG_REAL_GATE, encoding="utf-8")
    (fix.proj / ".claude").mkdir(parents=True, exist_ok=True)
    (fix.proj / ".claude" / "settings.json").write_text(SETTINGS_BEFORE, encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "chore: seed")
    fix.run()
    (fix.proj / ".claude" / "settings.json").write_text(SETTINGS_AFTER, encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "fix(hooks): the post-tool hook timeout fits the budget")
    capturing_judge(
        fix,
        {
            "verdict": "stop",
            "reason": "ok",
            "next_action": "none",
            "regression_gate": regression_gate(),
            "class_sweep": {
                "applicable": True,
                "defect_class": defect_class,
                "locus": ".claude/settings.json",
                "search": search,
                "evidence": "",
                "evidence_kind": "none",
                "swept": False,
                "instruction": "count the other hook timeouts",
            },
            **({"proof_obligation": proof} if proof else {}),
        },
    )


def test_r3_a_search_that_misses_the_fixed_instance_is_replaced(wl):
    """CONTROL: before R.3 the block handed over `Run: grep -r 'post-tool' ...`, a search the fix's own diff never matches."""
    timeout_fix_world(wl, "grep -r 'post-tool' .claude/settings.json")
    out = wl.runj().out
    assert '"decision": "block"' in out, out[:600]
    assert "does not match the fix's own changed lines" in out, out[-1200:]
    assert "Run: grep -r 'post-tool'" not in out, out[-1200:]


def test_r3_inverse_a_search_that_finds_the_fixed_instance_is_kept(wl):
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json")
    out = wl.runj().out
    assert '"decision": "block"' in out, out[:600]
    assert "Run: grep -rn" in out, out[-1200:]
    assert "does not match the fix's own changed lines" not in out, out[-1200:]


# ---- R.18: the discharge reads what the lead actually ran (second retro, point #2) ---------------

EVIDENCED_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_classsweep as CS
import wl_proofcheck as PF
fn = CS.sweep_evidenced if sys.argv[4] == "sweep" else PF.proof_evidenced
print(json.dumps(fn(json.loads(sys.argv[2]), sys.argv[3])))
"""


def evidenced(fix, fields: dict, rule: str = "sweep") -> bool:
    at = time.time() - 600
    outstanding = dict(fields, fires=1, at=at, first_at=at)
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            EVIDENCED_SNIPPET,
            str(wlfix.STOP_DIR),
            json.dumps(outstanding),
            str(fix.transcript),
            rule,
        ],
        capture_output=True,
        text=True,
        env=fix.stop_env(),
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-600:]
    return json.loads(proc.stdout)


ORACLE_DEMAND = {"defect_class": "x", "search": r"grep -r 'bash_results\|oracle' .ci/x/"}
FIND_DEMAND = {"defect_class": "x", "search": "find .ci/x -name '*d.py' -type f"}


def test_r18_a_near_literal_rerun_discharges_the_sweep(wl):
    """CONTROL, 16:10:39Z: the lead ran the same paths with a shared alternative, and the demand stayed owed for three more stops because the whole pattern was not a substring of the command."""
    plant_search_call(wl, r"grep -rln 'bash_results\|ORACLES\b' .ci/x/", 300)
    assert evidenced(wl, ORACLE_DEMAND) is True


def test_r18_a_find_demand_run_verbatim_discharges(wl):
    """CONTROL, 16:29:15Z: a `find` demand run verbatim was never discharged, because `search_pattern` read grep and rg only."""
    plant_search_call(wl, "find .ci/x -name '*d.py' -type f", 300)
    assert evidenced(wl, FIND_DEMAND) is True


def test_r18_inverse_a_shared_word_without_a_shared_path_stays_owed(wl):
    plant_search_call(wl, "grep -r 'oracle' docs/", 300)
    assert evidenced(wl, ORACLE_DEMAND) is False, "an alternative with no shared path discharged it"
    wl.setup()
    plant_search_call(wl, "grep -rn 'bash' .ci/x/", 300)
    assert evidenced(wl, ORACLE_DEMAND) is False, "a shared path with no 6-character alternative"
    wl.setup()
    plant_search_call(wl, "find .ci/x -name '*.ts'", 300)
    assert evidenced(wl, FIND_DEMAND) is False, "a different find glob discharged it"
    wl.setup()
    plant_search_call(wl, "find .ci/x -name '*d.py' -type f", 300, result=False)
    assert evidenced(wl, FIND_DEMAND) is False, "a find with no result discharged it"


PROOF_DEMAND = {"transform_kind": "reflow of comments", "scope": "packages/x comments"}


def test_r18_a_shape_cluster_diff_on_the_scope_discharges_the_proof(wl):
    """CONTROL: before R.18 a proof demand had no discharge at all; it rode 16:10:30, 16:23:57 and 16:29:10."""
    plant_search_call(
        wl, "python3 .ci/scripts/quality/shape_cluster_diff.py --rev HEAD packages/x", 300
    )
    assert evidenced(wl, PROOF_DEMAND, "proof") is True


def test_r18_inverse_a_proof_elsewhere_or_another_tool_stays_owed(wl):
    plant_search_call(wl, "python3 .ci/scripts/quality/shape_cluster_diff.py --rev HEAD docs/", 300)
    assert evidenced(wl, PROOF_DEMAND, "proof") is False, "a proof over another path"
    wl.setup()
    plant_search_call(wl, "git diff --stat HEAD packages/x", 300)
    assert evidenced(wl, PROOF_DEMAND, "proof") is False, "a diff stat is not a proof"
    wl.setup()
    plant_search_call(
        wl, "python3 .ci/scripts/quality/shape_cluster_diff.py --rev HEAD packages/x", 300, False
    )
    assert evidenced(wl, PROOF_DEMAND, "proof") is False, "a proof with no result"


def test_r18_the_real_stop_asks_no_proof_followup_the_transcript_answers(wl):
    """CONTROL for the wiring at wl_judge.run_judge: before R.18 `PF.load_outstanding()` was used raw, so the follow-up was asked whatever the transcript showed."""
    deferral_world(wl)
    plant_demand(wl, "proofcheck", PROOF_DEMAND, 600)
    plant_search_call(
        wl, "python3 .ci/scripts/quality/shape_cluster_diff.py --rev HEAD packages/x", 300
    )
    wl.say("answer\n\n## Remaining\n- the quarantine decision, deferred with its justification")
    wl.runj()
    assert PROOF_MARKER not in prompt_of(wl), "the proof follow-up was asked again"


def test_r18_adversarial_the_real_stop_still_follows_up_an_unrun_proof(wl):
    deferral_world(wl)
    plant_demand(wl, "proofcheck", PROOF_DEMAND, 600)
    wl.runj()
    assert PROOF_MARKER in prompt_of(wl), prompt_of(wl)[-1200:]


LONG_OWED = "grep -rn 'owed_" + "x" * 215 + "_tail' .claude/settings.json"


def test_r18_a_long_still_owed_search_is_shown_in_full(wl):
    """CONTROL, 16:13:17Z: the block read "STILL OWED: A bash orac"; the owed search sat at the end of `reason`, under apply_order's 400-character cap and still_owed_sentence's 160."""
    assert len(LONG_OWED) >= 250
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json")
    plant_sweep_demand(wl, 600, search=LONG_OWED)
    out = wl.runj().out
    assert '"decision": "block"' in out, out[:600]
    text = json.loads(out)["reason"]
    line = next((ln for ln in text.splitlines() if "STILL OWED (run to discharge)" in ln), "")
    assert LONG_OWED in line, text[-1500:]


def test_r18_adversarial_a_dropped_owed_search_is_never_handed_over(wl):
    """A demand is banked whatever its search validated to, so the STILL OWED line must not re-emit a search `enforce` dropped: the line that carries it is now outside every cap and every filter on `next_action`."""
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json")
    plant_sweep_demand(wl, 600, search="git clean -xdf .claude/")
    out = wl.runj().out
    text = json.loads(out)["reason"]
    assert "STILL OWED (run to discharge)" in text, text[-1500:]
    assert "git clean" not in text, text[-1500:]


# ---- R.19: a gitlink's own files, and an ungrounded fire is advisory ----------------------------

FIXSET_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_reggate as R
print(json.dumps(R.fixset_files(sys.argv[2], json.loads(sys.argv[3]))))
"""


def fixset(fix, ids: list[str]) -> tuple[list[str], str]:
    proc = subprocess.run(
        [sys.executable, "-c", FIXSET_SNIPPET, str(wlfix.STOP_DIR), str(fix.proj), json.dumps(ids)],
        capture_output=True,
        text=True,
        env=fix.stop_env(),
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-600:]
    files, provenance = json.loads(proc.stdout)
    return files, provenance


def gitlink_world(fix) -> object:
    """A parent repo carrying `sub` as a gitlink (no .gitmodules needed), then a `sub` commit adding tests/a.test.ts."""
    fix.reg_repo()
    sub = fix.proj / "sub"
    sub.mkdir()
    for args in (
        ("init", "-q"),
        ("config", "user.email", "t@t"),
        ("config", "user.name", "t"),
    ):
        subprocess.run(["git", *args], cwd=str(sub), check=True, capture_output=True)
    (sub / "src.ts").write_text("one\n", encoding="utf-8")
    subprocess.run(["git", "add", "-A"], cwd=str(sub), check=True, capture_output=True)
    subprocess.run(["git", "commit", "-qm", "seed"], cwd=str(sub), check=True, capture_output=True)
    fix.git("add", "sub")
    fix.git("commit", "-qm", "chore: add sub")
    (sub / "tests").mkdir()
    (sub / "tests" / "a.test.ts").write_text("test\n", encoding="utf-8")
    subprocess.run(["git", "add", "-A"], cwd=str(sub), check=True, capture_output=True)
    subprocess.run(["git", "commit", "-qm", "test"], cwd=str(sub), check=True, capture_output=True)
    return sub


def test_r19_a_moved_gitlink_lists_the_submodule_files(wl):
    """CONTROL, 16:23:57Z: "no test files appear in this fix-set" while the tests sat in private/account commit aea435154; the fix-set listed only the gitlink path."""
    gitlink_world(wl)
    files, _how = fixset(wl, ["tickid01"])
    assert "sub/tests/a.test.ts" in files, files
    wl.git("add", "sub")
    wl.git("commit", "-qm", "fix: bump sub")
    sha = wl.git("rev-parse", "HEAD").stdout.strip()
    files, how = fixset(wl, [sha])
    assert how == "diff-tree", how
    assert "sub/tests/a.test.ts" in files, files


def test_r19_inverse_an_unmoved_gitlink_adds_nothing(wl):
    gitlink_world(wl)
    wl.git("add", "sub")
    wl.git("commit", "-qm", "fix: bump sub")
    (wl.proj / "base.txt").write_text("changed\n", encoding="utf-8")
    files, _how = fixset(wl, ["tickid01"])
    assert files == ["base.txt"], files


UNGROUNDED_TEXT = "queued here instead of blocking"


def queued_keys(fix) -> list[str]:
    path = fix.stem(".state-deadbeef.json")
    if not path.is_file():
        return []
    doc = json.loads(path.read_text(encoding="utf-8"))
    return [str(e.get("key")) for e in (doc.get("outq") or {}).get("items") or []]


def advised(fix, got) -> bool:
    """The `sweep-ungrounded` advisory reached the session: still queued, or drained into this stop's allow report."""
    return UNGROUNDED_TEXT in got.out or any(
        k.startswith("sweep-ungrounded") for k in queued_keys(fix)
    )


def test_r19_an_ungrounded_sweep_fire_is_an_advisory(wl):
    """CONTROL, 15:49:19Z and 16:10:30Z: the block's own text said UNVERIFIED and it blocked anyway."""
    timeout_fix_world(
        wl, "grep -rn '\"timeout\"' .claude/settings.json", "hook timeout values over the budget"
    )
    got = wl.runj()
    assert got.decision != "block", got.out[:800]
    assert advised(wl, got), got.out[-1500:]


def test_r19_an_ungrounded_proof_fire_is_an_advisory(wl):
    proof = {
        "applicable": True,
        "transform_kind": "a reflow",
        "scope": "packages/nowhere",
        "proof_kind": "none",
        "evidence": "",
        "proof_attached": False,
        "instruction": "run a structural diff",
    }
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json", proof=proof)
    got = wl.runj()
    assert got.decision == "block", got.out[:600]
    assert "PROOF OBLIGATION" not in json.loads(got.out)["reason"], got.out[-1200:]
    assert advised(wl, got), queued_keys(wl)


def test_r19_inverse_a_grounded_fire_still_blocks(wl):
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json")
    got = wl.runj()
    assert got.decision == "block", got.out[:600]
    assert SWEEP_MARKER in got.out, got.out[-1200:]
    assert not advised(wl, got), queued_keys(wl)


# ---- R20260925.3: a covering `find` glob discharges the sweep (agent/plans/PLAN-stop-hook-retro-20260925.md section 2) ----

BASELINE_DEMAND = {
    "defect_class": "shrink-only baselines",
    "search": "find .ci/config .ci/rediacc_ci -name '*-baseline.json' -type f",
}
BASELINE_COVER = "find .ci/config .ci/rediacc_ci scripts/data -name '*baseline*.json' -type f"


def test_r25_3_a_covering_find_glob_with_a_shared_path_discharges(wl):
    """CONTROL, 19:50:04 marker against the 19:50:12 command: a superset of the glob and the paths, and the demand stayed owed because `near_literal` needs the demand's glob as a substring."""
    plant_search_call(wl, BASELINE_COVER, 300)
    assert evidenced(wl, BASELINE_DEMAND) is True


def test_r25_3_inverse_a_narrower_glob_stays_owed(wl):
    plant_search_call(wl, "find .ci/config .ci/rediacc_ci -name 'ci-baseline.json' -type f", 300)
    assert evidenced(wl, BASELINE_DEMAND) is False, "a narrower glob discharged it"


def test_r25_3_inverse_a_covering_glob_with_no_shared_path_stays_owed(wl):
    plant_search_call(wl, "find scripts/data -name '*baseline*.json' -type f", 300)
    assert evidenced(wl, BASELINE_DEMAND) is False, "a covering glob over other paths discharged it"


def test_r25_3_inverse_a_case_sensitive_cover_of_an_iname_demand_stays_owed(wl):
    demand = dict(BASELINE_DEMAND, search=BASELINE_DEMAND["search"].replace("-name", "-iname"))
    plant_search_call(wl, BASELINE_COVER, 300)
    assert evidenced(wl, demand) is False, "-name does not cover an -iname demand"
    wl.setup()
    plant_search_call(wl, BASELINE_COVER.replace("-name", "-iname"), 300)
    assert evidenced(wl, demand) is True, "an -iname cover of an -iname demand"


# ---- R20260925.4: shape_cluster_diff's JSON key-path mode discharges the locale proof --------------

SHAPE_TOOL = wlfix.STOP_DIR.parents[2] / ".ci" / "scripts" / "quality" / "shape_cluster_diff.py"
LOCALES = "packages/cli/src/i18n/locales"
LOCALE_PROOF_DEMAND = {
    "transform_kind": "Automatic translation key regeneration across 16 locales",
    "scope": "packages/cli/src/i18n/locales/",
}
LOCALE_PROOF_CMD = ".ci/scripts/quality/shape_cluster_diff.py --rev HEAD " + LOCALES


def run_shape_tool_on_locales(fix) -> subprocess.CompletedProcess:
    """The real tool in a throwaway repo: one committed locale file, then a working-tree edit adding a key."""
    repo = fix.base / "locrepo"
    loc = repo / LOCALES / "de" / "cli.json"
    loc.parent.mkdir(parents=True, exist_ok=True)
    loc.write_text(json.dumps({"commands": {"up": "Hoch"}}, indent=2), encoding="utf-8")
    git = ["git", "-c", "user.email=t@example.invalid", "-c", "user.name=t"]
    for argv in (["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "base"]):
        subprocess.run(git + argv, cwd=repo, check=True, capture_output=True)
    loc.write_text(
        json.dumps({"commands": {"up": "Hoch", "down": "Runter"}}, indent=2), encoding="utf-8"
    )
    return subprocess.run(
        [sys.executable, str(SHAPE_TOOL), "--rev", "HEAD", LOCALES],
        cwd=repo,
        capture_output=True,
        text=True,
        check=False,
    )


def test_r25_4_the_ordered_proof_is_a_key_diff_and_discharges_the_locale_demand(wl):
    """CONTROL: the judge ordered `shape_cluster_diff` on the locales, a tool that shaped JSON as prose lines. It now reports key paths, and the ordered command discharges the demand through the unwidened PROOF_TOOL_RE."""
    ran = run_shape_tool_on_locales(wl)
    assert ran.returncode == 0, ran.stdout + ran.stderr
    assert "added commands.down" in ran.stdout, ran.stdout
    plant_search_call(wl, LOCALE_PROOF_CMD, 300)
    assert evidenced(wl, LOCALE_PROOF_DEMAND, "proof") is True


def test_r25_4_inverse_a_hand_rolled_key_diff_or_another_scope_stays_owed(wl):
    """PROOF_TOOL_RE stays narrow: the lead's own key diff at 19:44:02 is not the proof tool, and the tool over another tree is not the scope."""
    plant_search_call(
        wl, "python3 -c 'import json; print(\"unexpected 0\")' " + LOCALES + "/de/cli.json", 300
    )
    assert evidenced(wl, LOCALE_PROOF_DEMAND, "proof") is False, "a hand-rolled key diff"
    wl.setup()
    plant_search_call(wl, LOCALE_PROOF_CMD.replace("packages/cli", "packages/www"), 300)
    assert evidenced(wl, LOCALE_PROOF_DEMAND, "proof") is False, "the tool over another tree"


# ---- R20260925.1: a writer's Bash-made writes are its edits too ------------------------------------

# A3 (agent aee082fbda5047b70) on 2026-09-24, verbatim from its transcript except the checkout path, which is the fixture's. Every one of these went through Bash, so `edit_paths` saw none of them and the judge at 19:47:31 and 19:50:04 asked the lead to sweep and prove them.
A3_CMDS = {
    "18:16:01": (
        "cd {root}/.claude/rediacc_hooks/guards && for f in $(grep -l '^TWIN = \"' *.py | sort); do\n"
        '  sed -i \'/^TWIN = "/d\' "$f"\n'
        "done\n"
        'echo "done"\n'
        "grep -l '^TWIN = \"' *.py | wc -l"
    ),
    "18:40:48": (
        "python3 - <<'EOF'\n"
        "import json\n"
        'p = "scripts/data/enumeration-vacuity-baseline.json"\n'
        "d = json.load(open(p))\n"
        'before = len(d["unguarded"])\n'
        'd["unguarded"] = [x for x in d["unguarded"] if x != ".ci/scripts/quality/check_guard_feature_completeness.py"]\n'
        'json.dump(d, open(p, "w"), indent=2)\n'
        'open(p, "a").write("\\n")\n'
        "EOF"
    ),
    "18:41:43": (
        "python3 - <<'EOF'\n"
        "import json, subprocess\n"
        'orig_text = subprocess.run(["git","show","HEAD:.ci/config/prose-style-baseline.json"], capture_output=True, text=True, check=True).stdout\n'
        "d = json.loads(orig_text)\n"
        'with open(".ci/config/prose-style-baseline.json", "w", encoding="utf-8") as f:\n'
        "    json.dump(d, f, indent=1)\n"
        '    f.write("\\n")\n'
        "EOF"
    ),
    "18:43:26": (
        "git rm -r --cached .claude/oracles >/dev/null 2>&1; rm -rf .claude/oracles\n"
        "ls .claude/oracles 2>&1\n"
        "git status --porcelain .claude/oracles | head -5"
    ),
}
# The dirty file each command leaves behind in the fixture.
A3_FILES = {
    "18:16:01": ".claude/rediacc_hooks/guards/block_x.py",
    "18:40:48": "scripts/data/enumeration-vacuity-baseline.json",
    "18:41:43": ".ci/config/prose-style-baseline.json",
    "18:43:26": ".claude/oracles/block_x.sh",
}
# A file ONLY the lead changed, in the same directory as one A3 rewrote (Decision 2's adversarial case).
LEAD_NEIGHBOUR = ".ci/config/lead-only.json"

BASH_PATHS_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_roster as R
print(json.dumps(sorted(R.bash_write_paths(sys.argv[2], sys.argv[3], sys.argv[3]))))
"""


def bash_paths(fix, cmd: str) -> list:
    proc = subprocess.run(
        [sys.executable, "-c", BASH_PATHS_SNIPPET, str(wlfix.STOP_DIR), cmd, str(fix.proj)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-600:]
    return json.loads(proc.stdout)


def add_bash(fix, aid: str, command: str) -> None:
    """Insert a Bash call into the agent's transcript, before its final record, run from the checkout root."""
    tx = subagents_dir(fix) / ("agent-%s.jsonl" % aid)
    st = tx.stat()
    call = {
        "type": "assistant",
        "cwd": str(fix.proj),
        "message": {
            "content": [
                {"type": "tool_use", "id": "tu_bash", "name": "Bash", "input": {"command": command}}
            ]
        },
    }
    lines = tx.read_text(encoding="utf-8").splitlines(keepends=True)
    tx.write_text("".join(lines[:-1]) + json.dumps(call) + "\n" + lines[-1], encoding="utf-8")
    os.utime(tx, (st.st_atime, st.st_mtime))


def test_r25_1_each_a3_command_names_the_file_it_wrote(wl):
    """The four A3 commands, one by one: a `"$f"` operand under a `cd` covers the directory it runs in, a Python heredoc that writes counts its repo-path literals, and `git rm -r` / `rm -rf` cover the directory they remove."""
    root = str(wl.proj)
    got = {k: bash_paths(wl, c.format(root=root)) for k, c in A3_CMDS.items()}
    assert got["18:16:01"] == [".claude/rediacc_hooks/guards"], got
    assert "scripts/data/enumeration-vacuity-baseline.json" in got["18:40:48"], got
    assert got["18:41:43"] == [".ci/config/prose-style-baseline.json"], got
    assert got["18:43:26"] == [".claude/oracles"], got


def test_r25_1_inverse_a_read_only_command_writes_nothing(wl):
    """One fact apart from each fire: the same verbs and paths READ, never written. A `sed` without `-i`, a Python body that only loads, a `git status` of the removed tree, a quoted `rm -rf` inside a grep pattern, and an unknowable operand whose literal part is the whole checkout (never the whole tree)."""
    for cmd in (
        "cd {root}/.claude/rediacc_hooks/guards && sed -n '/^TWIN = \"/p' block_x.py",
        "python3 - <<'EOF'\nimport json\nd = json.load(open(\"scripts/data/enumeration-vacuity-baseline.json\"))\nEOF",
        "git status --porcelain .claude/oracles | head -5; ls .claude/oracles",
        "grep -rn 'rm -rf .claude/oracles' .claude/hooks",
        'rm -rf "$x"',
    ):
        assert bash_paths(wl, cmd.format(root=str(wl.proj))) == [], cmd


def a3_world(fix, with_bash: bool) -> None:
    """A3 live, its four Bash rewrites on disk and in its transcript (when `with_bash`), and the lead's own tick touching code, with a lead-only neighbour file."""
    fix.say("done for now\n\n## Remaining\n- #wr01 rides the writer")
    fix.brief_now()
    fix.hand_now()
    fix.reg_repo()
    (fix.proj / "package.json").write_text(PKG_REAL_GATE, encoding="utf-8")
    for rel in [*A3_FILES.values(), LEAD_NEIGHBOUR]:
        (fix.proj / rel).parent.mkdir(parents=True, exist_ok=True)
        (fix.proj / rel).write_text("one\n", encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "chore: seed")
    fix.run()
    for rel in [*A3_FILES.values(), LEAD_NEIGHBOUR]:
        if rel.startswith(".claude/oracles/"):
            (fix.proj / rel).unlink()
        else:
            (fix.proj / rel).write_text("two\n", encoding="utf-8")
    mk_sub(fix, WRITER, "general-purpose", 1, last="tool_use")
    if with_bash:
        for cmd in A3_CMDS.values():
            add_bash(fix, WRITER, cmd.format(root=str(fix.proj)))
    plant_lease(fix, "wr01", WRITER)
    sha = fix.git("rev-parse", "--short", "HEAD").stdout.strip()
    fix.add_item("- [x] (deadbeef) fixed the config reader in %s, %s" % (LEAD_NEIGHBOUR, sha))
    capturing_judge(
        fix,
        {
            "verdict": "stop",
            "reason": "ok",
            "next_action": "none",
            "regression_gate": regression_gate(),
        },
    )


def test_r25_1_a3s_bash_writes_leave_the_leads_fixset(wl):
    """CONTROL, the 19:47:31 and 19:50:04 incident: all four A3 files are subtracted, and the lead-only file beside A3's baseline still draws the questions."""
    a3_world(wl, with_bash=True)
    wl.runj()
    prompt = prompt_of(wl)
    assert PROOF_MARKER in prompt, prompt[-1500:]
    listed = fixset_block(prompt)
    assert LEAD_NEIGHBOUR in listed, listed
    for rel in A3_FILES.values():
        assert rel not in listed, (rel, listed)


def test_r25_1_inverse_the_same_files_without_the_bash_calls_stay_in_the_fixset(wl):
    """One fact apart: the same dirty files and the same live writer, but its transcript never ran the commands, so nothing ties them to it and they are the lead's."""
    a3_world(wl, with_bash=False)
    wl.runj()
    listed = fixset_block(prompt_of(wl))
    for rel in A3_FILES.values():
        assert rel in listed, (rel, listed)


# ---- R20260925.2: a writer's paths stay out until its item is ticked, and the tick answers for them ---


def test_r25_2_a_finished_writer_with_an_unticked_item_stays_subtracted(wl):
    """CONTROL, A3 at 19:50:04: finished 41 seconds earlier, its edits unverified and its item open. Before R.2 a finished writer's edits were the lead's at once."""
    tick_world(wl, writer_live=False, lead_file="packages/x/b.ts", writer_item="open")
    wl.runj()
    listed = fixset_block(prompt_of(wl))
    assert "packages/x/b.ts" in listed, listed
    assert "packages/x/a.ts" not in listed, listed


def test_r25_2_inverse_the_same_writer_with_its_item_ticked_is_the_leads_again(wl):
    tick_world(wl, writer_live=False, lead_file="packages/x/b.ts", writer_item="ticked")
    wl.runj()
    listed = fixset_block(prompt_of(wl))
    assert "packages/x/a.ts" in listed, listed


def writer_tick_world(fix, leased: bool) -> None:
    """The writer's OWN item is the new tick: a writer-edited `a.ts` and a lead-only `b.ts` are dirty, and the item was (or, for the inverse, was not) leased to the writer."""
    fix.say("done for now\n\n## Remaining\n- nothing open")
    fix.brief_now()
    fix.hand_now()
    fix.reg_repo()
    (fix.proj / "package.json").write_text(PKG_REAL_GATE, encoding="utf-8")
    for rel in ("packages/x/a.ts", "packages/x/b.ts"):
        (fix.proj / rel).parent.mkdir(parents=True, exist_ok=True)
        (fix.proj / rel).write_text("one\n", encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "chore: seed")
    fix.run()
    for rel in ("packages/x/a.ts", "packages/x/b.ts"):
        (fix.proj / rel).write_text("two\n", encoding="utf-8")
    mk_sub(fix, WRITER, "general-purpose", 30, last="end_turn", running=False)
    add_edit(fix, WRITER, "packages/x/a.ts")
    plant_item(fix, "wi000001", WRITER_ITEM_TEXT, worker=WRITER if leased else "", ticked=True)
    capturing_judge(
        fix,
        {
            "verdict": "stop",
            "reason": "ok",
            "next_action": "none",
            "regression_gate": regression_gate(),
        },
    )


def test_r25_2_a_writers_tick_is_asked_about_its_writers_files_only(wl):
    """The tick of an item a writer worked is asked about that writer's dirty files, under the `item-writers` provenance, not about the lead's `b.ts`."""
    writer_tick_world(wl, leased=True)
    wl.runj()
    prompt = prompt_of(wl)
    listed = fixset_block(prompt)
    assert "packages/x/a.ts" in listed, listed
    assert "packages/x/b.ts" not in listed, listed
    assert "narrowed to the files those writers changed" in prompt, listed


def test_r25_2_inverse_an_item_that_never_had_a_worker_keeps_the_status_arm(wl):
    writer_tick_world(wl, leased=False)
    wl.runj()
    prompt = prompt_of(wl)
    listed = fixset_block(prompt)
    assert "packages/x/a.ts" in listed, listed
    assert "packages/x/b.ts" in listed, listed
    assert "narrowed to the files those writers changed" not in prompt, listed


# ---- the stop's own In-flight refresh is not the session's work -------------------------------


def _queue_repo(tmp_path, head_text):
    wlfix.paths.on_sys_path(wlfix.STOP_DIR)
    pq = importlib.import_module("wl_planqueue")
    rg = importlib.import_module("wl_reggate")

    rel = pq.QUEUE_REL
    (tmp_path / rel).parent.mkdir(parents=True)
    (tmp_path / rel).write_text(head_text, encoding="utf-8")
    for args in (
        ["init", "-q"],
        ["add", "-A"],
        ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "seed"],
    ):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)
    return pq, rg, tmp_path / rel


def test_inflight_only_refresh_of_queue_md_is_not_fixset_work(tmp_path):
    """A stop that only rewrote the `## In flight` block (or added the section to a HEAD without it) asks nothing about QUEUE.md."""
    pq, rg, path = _queue_repo(tmp_path, "# Queue\n\n## Promoted\n\n- a\n")
    path.write_text(
        pq.with_inflight(path.read_text(encoding="utf-8"), "- Mode: x\n"), encoding="utf-8"
    )
    assert rg._hook_refresh_only(str(tmp_path), pq.QUEUE_REL)
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "s2"],
        cwd=tmp_path,
        check=True,
        capture_output=True,
    )
    path.write_text(
        pq.with_inflight(path.read_text(encoding="utf-8"), "- Mode: y\n"), encoding="utf-8"
    )
    assert rg._hook_refresh_only(str(tmp_path), pq.QUEUE_REL)
    assert rg.fixset_files(str(tmp_path), [])[0] == []


def test_real_queue_md_edit_outside_the_block_still_counts(tmp_path):
    """PLANTED RED: an edit outside the markers, with or without a refreshed block, stays in the fix-set."""
    pq, rg, path = _queue_repo(tmp_path, "# Queue\n\n## Promoted\n\n- a\n")
    text = pq.with_inflight(path.read_text(encoding="utf-8"), "- Mode: x\n")
    path.write_text(text.replace("- a\n", "- a\n- b\n"), encoding="utf-8")
    assert not rg._hook_refresh_only(str(tmp_path), pq.QUEUE_REL)
    assert pq.QUEUE_REL in rg.fixset_files(str(tmp_path), [])[0]


def test_progress_only_refresh_of_queue_md_is_not_fixset_work(tmp_path):
    """The stop re-renders the `## Promoted` progress block too (wl_planqueue.with_fresh_progress), so a change confined to it asks nothing; a hand edit beside it still counts."""
    pq, rg, path = _queue_repo(tmp_path, "# Queue\n\n## Promoted\n\n1. agent/plans/PLAN-a.md\n")
    base = path.read_text(encoding="utf-8")
    path.write_text(pq.with_progress(base, "Promoted: 0 of 1 plans done.\n"), encoding="utf-8")
    assert rg._hook_refresh_only(str(tmp_path), pq.QUEUE_REL)
    path.write_text(
        pq.with_progress(base, "Promoted: 0 of 1 plans done.\n").replace(
            "PLAN-a.md\n", "PLAN-a.md\n2. agent/plans/PLAN-b.md\n"
        ),
        encoding="utf-8",
    )
    assert not rg._hook_refresh_only(str(tmp_path), pq.QUEUE_REL)


# ---- a hook-appended ledger is exempt only for appended rows ------------------------------------


def _ledger_repo(tmp_path, rows):
    rel = "agent/ledgers/effort-outcomes.jsonl"
    _pq, rg, _ = _queue_repo(tmp_path, "# Queue\n")
    path = tmp_path / rel
    path.parent.mkdir(parents=True)
    path.write_text(rows, encoding="utf-8")
    for args in (
        ["add", "-A"],
        ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "ledger"],
    ):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)
    return rg, rel, path


def test_ledger_rows_appended_by_the_stop_are_not_fixset_work(tmp_path):
    rg, rel, path = _ledger_repo(tmp_path, '{"id": 1}\n')
    path.write_text('{"id": 1}\n{"id": 2}\n', encoding="utf-8")
    assert rg._hook_refresh_only(str(tmp_path), rel)


def test_ledger_hand_edit_or_rewrite_stays_in_the_fixset(tmp_path):
    """RED-FIRST (9ad6a759.1): the unconditional exemption hid a rewritten row; only an append keeps the exemption."""
    rg, rel, path = _ledger_repo(tmp_path, '{"id": 1}\n{"id": 2}\n')
    path.write_text('{"id": 1}\n{"id": 9}\n', encoding="utf-8")
    assert not rg._hook_refresh_only(str(tmp_path), rel)
    assert rel in rg.fixset_files(str(tmp_path), [])[0]
    path.write_text('{"id": 1}\n', encoding="utf-8")
    assert not rg._hook_refresh_only(str(tmp_path), rel)


def test_ledger_append_check_fails_closed_when_git_fails(tmp_path, monkeypatch):
    """efc0896d.1: a failed git call is not 'HEAD lacks the file'; the rewritten ledger stays in the fix-set."""
    rg, rel, path = _ledger_repo(tmp_path, '{"id": 1}\n')
    path.write_text('{"id": 9}\n', encoding="utf-8")
    # Both git paths fail the way a broken repo fails: the old reader went through C._git, which answers "" on any
    # failure and so read a failed show as "HEAD lacks the file"; the test fails against that reader.
    monkeypatch.setattr(rg.C, "_git", lambda *_a, **_k: "")
    monkeypatch.setattr(rg.C, "git_run", lambda *_a, **_k: (128, b""))
    assert not rg._hook_refresh_only(str(tmp_path), rel)
    monkeypatch.setattr(rg.C, "git_run", lambda *_a, **_k: None)
    assert not rg._hook_refresh_only(str(tmp_path), rel)


def test_untracked_ledger_directory_is_hook_state_only_for_hook_ledgers(tmp_path):
    """9ad6a759.3: the untracked-directory arm, both ways."""
    _pq, rg, _ = _queue_repo(tmp_path, "# Queue\n")
    d = tmp_path / "agent" / "ledgers"
    d.mkdir(parents=True)
    (d / "effort-outcomes.jsonl").write_text('{"id": 1}\n', encoding="utf-8")
    assert rg._hook_refresh_only(str(tmp_path), "agent/ledgers/")
    (d / "other.jsonl").write_text("x\n", encoding="utf-8")
    assert not rg._hook_refresh_only(str(tmp_path), "agent/ledgers/")

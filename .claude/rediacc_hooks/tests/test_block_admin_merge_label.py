"""The `operational-reason` PR label comes from the operator, never from the session the plan gate refused (review f4b0e9f3.2).

THE DEFECT. Commit f4b0e9f35e made the `operational-reason` PR label admit a merge whose plan group is refused, and block_admin_merge's PLAN_MESSAGE told the refused session to POST that label itself (`gh api repos/<repo>/issues/<n>/labels -X POST -f 'labels[]=operational-reason'`). No guard looked at who adds it, so the agent could admit its own refused merge in two Bash calls.

THE RULE (CLAUDE.md pr.merge-condition; ruling ASKED:2026-12-09T11:13Z): the label carries the merge with a plan group open, and its reason is a row of agent/ledgers/operational-reasons.jsonl. It is an exception to the plan gate, so the gate cannot be the one to grant it: the label is the operator's to add, or the agent's on the operator's answer, proven by an `ASKED:<YYYY-MM-DDTHH:MM>Z` minute that matches an AskUserQuestion answer in the payload's transcript within 300 s (`wl_checks._asked_in_transcript`, the proof block_unasked_release and block_vm_unverified_push use).

WHAT THIS SUITE ASSERTS, through the live dispatcher: the refusal text no longer instructs a self-add and names the operator and the ASKED path; every spelling of a label add (gh pr/issue edit and create, gh api REST and GraphQL, gh label, curl) is refused without a proven minute; reads, removals, other labels and prose pass; a proven minute admits the add, an unproven one or one with no transcript does not.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.guards import block_admin_merge as guard

HOOKS = pathlib.Path(__file__).resolve().parents[1]
REPO = HOOKS.parents[1]
DISPATCH = HOOKS / "dispatch.py"
STEM = "block_admin_merge"
MARK = "adds the `operational-reason` label"


@pytest.fixture(scope="module")
def tr(tmp_path_factory):
    """A transcript with one AskUserQuestion answered at 2026-01-01T00:00:30Z."""
    return _edit_suite.transcript("2026-01-01T00:00:30Z", str(tmp_path_factory.mktemp("tr")))


def _run(command, transcript=None, cwd=None):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(REPO))
    doc = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd or REPO)}
    if transcript:
        doc["transcript_path"] = transcript
    proc = subprocess.run(
        [sys.executable, str(DISPATCH), STEM],
        input=json.dumps(doc),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(cwd or REPO),
        timeout=60,
    )
    assert proc.returncode in (0, 2), proc.stderr[-1500:]
    return proc.returncode == 2, proc.stderr


def test_plan_refusal_does_not_tell_the_agent_to_add_the_label():
    """The old text named the REST call that adds the label; the new one names the operator and the ASKED path."""
    text = guard.PLAN_MESSAGE
    assert "labels -X POST" not in text, text
    assert "labels[]=operational-reason" not in text, text
    assert "operator" in text, text
    assert "ASKED:" in text, text
    assert "agent/ledgers/operational-reasons.jsonl" in text, text


REFUSED = [
    "gh pr edit 42 --add-label operational-reason",
    "gh pr edit 42 --add-label=bug,operational-reason",
    "gh pr edit --repo rediacc/console 42 --add-label 'Operational-Reason'",
    'L=operational-reason; gh pr edit 42 --add-label "$L"',
    "gh issue edit 42 --add-label operational-reason",
    "gh pr create --draft --title t --body b --label operational-reason",
    "gh api repos/rediacc/console/issues/42/labels -X POST -f 'labels[]=operational-reason'",
    "gh api -X POST repos/{owner}/{repo}/issues/42/labels -f labels[]=operational-reason",
    "gh api repos/rediacc/console/issues/42/labels -f 'labels[]=operational-reason'",
    "gh api --method PUT repos/rediacc/console/issues/42/labels --input labels.json",
    "gh api repos/rediacc/console/labels -f name=operational-reason",
    'gh api graphql -f query=\'mutation { addLabelsToLabelable(input:{labelableId:"P", labelIds:["L"]}) { clientMutationId } }\'',
    "gh label create operational-reason --color ff0000",
    "gh label edit old-name --name operational-reason",
    "sh -c 'gh pr edit 42 --add-label operational-reason'",
    "gh pr edit 42 -loperational-reason",
    "curl -F labels=@labels.json https://api.github.com/repos/rediacc/console/issues/42/labels",
    "curl --data-urlencode labels@f.txt https://api.github.com/repos/rediacc/console/issues/42/labels",
    "curl -X POST --upload-file f.json https://api.github.com/repos/rediacc/console/issues/42/labels",
    "curl -T f.json https://api.github.com/repos/rediacc/console/issues/42/labels",
    'curl -d -XDELETE -d \'{"labels":["operational-reason"]}\' https://api.github.com/repos/rediacc/console/issues/42/labels',
    "wget --post-file=f.json https://api.github.com/repos/rediacc/console/issues/42/labels",
    "gh pr create -t t -b b -l=bug,operational-reason",
    "gh label edit old-name -noperational-reason",
    'curl -X POST -d "$(cat labels.json)" https://api.github.com/repos/rediacc/console/issues/42/labels',
    "wget --body-file=labels.json --method=POST https://api.github.com/repos/rediacc/console/issues/42/labels",
    "curl -X POST -H 'Authorization: token x' -d '{\"labels\":[\"operational-reason\"]}' https://api.github.com/repos/rediacc/console/issues/42/labels",
]


@pytest.mark.parametrize("command", REFUSED)
def test_a_label_add_is_refused_without_an_operator_answer(command):
    blocked, err = _run(command)
    assert blocked, "admitted: %s" % command
    assert MARK in err, err


ADMITTED = [
    "gh pr edit 42 --add-label bug",
    "gh pr edit 42 --remove-label operational-reason",
    "gh pr view 42 --json labels",
    "gh api repos/rediacc/console/issues/42/labels",
    "gh api -X DELETE repos/rediacc/console/issues/42/labels/operational-reason",
    "gh label list",
    "echo 'gh pr edit 42 --add-label operational-reason'",
    "gh api repos/rediacc/console/issues/42/labels -X POST -f 'labels[]=bug'",
    "gh pr edit 42 -lbug",
    'curl -X DELETE -H "Authorization: token $(cat tok)" https://api.github.com/repos/rediacc/console/issues/42/labels/bug',
    'curl -X POST -d \'{"labels":["bug"]}\' https://api.github.com/repos/rediacc/console/issues/42/labels',
]


@pytest.mark.parametrize("command", ADMITTED)
def test_reads_removals_and_other_labels_pass(command):
    blocked, err = _run(command)
    assert not blocked, err


def test_a_proven_asked_minute_admits_the_add(tr):
    blocked, err = _run(
        "OPERATIONAL_REASON_ASKED=ASKED:2026-01-01T00:00Z gh pr edit 42 --add-label operational-reason",
        tr,
    )
    assert not blocked, err


@pytest.mark.parametrize(
    ("minute", "with_transcript"),
    [("2026-01-01T00:10Z", True), ("2026-01-01T00:00Z", False)],
)
def test_an_unproven_asked_minute_is_refused(tr, minute, with_transcript):
    blocked, err = _run(
        "OPERATIONAL_REASON_ASKED=ASKED:%s gh pr edit 42 --add-label operational-reason" % minute,
        tr if with_transcript else None,
    )
    assert blocked
    assert MARK in err, err

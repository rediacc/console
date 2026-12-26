#!/usr/bin/env python3
"""Controls for wl_previewsmoke (agent/plans/PLAN-preprod-simulation.md D-merge, box M1).

    python3 .claude/hooks/stop/test-wl_previewsmoke.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py. Each refusal has a passing twin built from the same fixture with one fact changed: a `success` job against `skipped`, a receipt for the head against one for another sha.
"""

import atexit
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import tempfile

import wl_previewsmoke as P

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)
T = controls.Controls("previewsmoke", floor=24)
check = T.check

_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="F",
    GIT_AUTHOR_EMAIL="f@example.invalid",
    GIT_COMMITTER_NAME="F",
    GIT_COMMITTER_EMAIL="f@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)


def git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True, env=_ENV
    ).stdout.strip()


def world():
    root = pathlib.Path(tempfile.mkdtemp(prefix="previewsmoke-"))
    atexit.register(shutil.rmtree, root, ignore_errors=True)
    git(root, "init", "-q")
    (root / "a").write_text("a\n", encoding="utf-8")
    git(root, "add", "--", "a")
    git(root, "commit", "-q", "-m", "seed")
    return root, git(root, "rev-parse", "HEAD")


def rollup(conclusion):
    nodes = [{"name": "CI Complete", "conclusion": "SUCCESS"}]
    if conclusion != "ABSENT":
        nodes.append({"name": P.JOB_NAME, "conclusion": conclusion})
    return nodes


# ---- job_state
for given, want in (
    ("SUCCESS", "success"),
    ("SKIPPED", "skipped"),
    ("CANCELLED", "cancelled"),
    ("FAILURE", "failure"),
    ("ABSENT", "absent"),
    ("", "pending"),
    (None, "pending"),
):
    check("job_state %r" % (given,), P.job_state(rollup(given if given != "" else "")), want)
check("job_state of a non-list", P.job_state(None), "absent")
check(
    "job_state ignores another job's success",
    P.job_state([{"name": "Deploy Preview", "conclusion": "SUCCESS"}]),
    "absent",
)

# ---- refusal: the job and the receipt
root, head = world()
check("a success job admits", P.refusal(rollup("SUCCESS"), root, head), "")
for state in ("SKIPPED", "CANCELLED", "FAILURE", "ABSENT"):
    check("%s without a receipt refuses" % state, bool(P.refusal(rollup(state), root, head)), True)

P.write_receipt(root, head)
check("a receipt for the head admits an absent job", P.refusal(rollup("ABSENT"), root, head), "")
check("a receipt for the head admits a skipped job", P.refusal(rollup("SKIPPED"), root, head), "")

other = "0" * 40
check("a receipt for another sha does not admit this head", P.receipt_ok(root, other), False)

# A second commit: the old receipt does not carry over to the new head.
(root / "a").write_text("b\n", encoding="utf-8")
git(root, "commit", "-q", "-a", "-m", "next")
head2 = git(root, "rev-parse", "HEAD")
check(
    "the old receipt does not admit the next head",
    bool(P.refusal(rollup("ABSENT"), root, head2)),
    True,
)
check("the old receipt still admits its own head", P.receipt_ok(root, head), True)

# A receipt whose recorded tree differs from the head's tree.
doc = json.loads(P.receipt_path(root, head).read_text(encoding="utf-8"))
doc["tree"] = "1" * 40
P.receipt_path(root, head).write_text(json.dumps(doc), encoding="utf-8")
check("a receipt with another tree is refused", P.receipt_ok(root, head), False)
P.receipt_path(root, head).write_text("not json", encoding="utf-8")
check("an unreadable receipt is refused", P.receipt_ok(root, head), False)
check("a short sha is refused", P.receipt_ok(root, head[:8]), False)
check("an empty sha is refused", P.receipt_ok(root, ""), False)
try:
    P.write_receipt(root, other)
    wrote = True
except ValueError:
    wrote = False
check("no receipt is written for an unresolvable commit", wrote, False)


# ---- the Stop hook's reading (a fake gh)
def runner(prs):
    def run(_argv, **_kw):
        return 0, json.dumps(prs), ""

    return run


def pr(number, sha, state, draft=False):
    return {
        "number": number,
        "headRefOid": sha,
        "statusCheckRollup": rollup(state),
        "isDraft": draft,
    }


root, head = world()
check("a green head is silence", P.text(root, runner([pr(7, head, "SUCCESS")])), None)
t = P.text(root, runner([pr(7, head, "SKIPPED")]))
check("a skipped head blocks and names the PR", bool(t) and "PR #7" in t and "skipped" in t, True)
check("a draft PR is not judged", P.text(root, runner([pr(7, head, "ABSENT", draft=True)])), None)
P.write_receipt(root, head)
check("a receipt makes the head silent", P.text(root, runner([pr(7, head, "ABSENT")])), None)


def failing(_argv, **_kw):
    return 1, "", "boom"


check("an unreadable gh answer is silence, never a block", P.text(root, failing), None)
v, text = P.verdict(root, "high", {}, runner([pr(9, "f" * 40, "ABSENT")]))
check("an unreadable table blocks (the floor of an unknown key)", v, "block")
check("the verdict carries the text", bool(text), True)
check(
    "nothing missing is (None, None)",
    P.verdict(root, "high", {}, runner([pr(7, head, "SUCCESS")])),
    (None, None),
)

T.exit()

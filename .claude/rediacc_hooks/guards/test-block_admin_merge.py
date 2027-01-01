#!/usr/bin/env python3
"""Control harness for block_admin_merge's plan gate (box L2 of agent/plans/PLAN-plan-per-pr-loop.md).

WHY A SUITE BESIDE THE GOLDEN. The differential corpus runs this guard under the harness's default `gh` stub, which answers nothing, so every merge stops at "could not resolve the PR" and the plan gate is never reached (the guard's own PORT NOTE). This file puts a `gh` stub on PATH that answers `gh pr view` with a console PR whose body each case sets, and a fixture checkout whose committed plans the gate
reads at `origin/<head>`.

WHAT A CASE ASSERTS. Only the plan gate's own verdict: `plan` means the refusal is the plan gate's (its message carries PLAN_MARK), `past` means the merge got past the plan gate. A `past` case is still refused further down in this fixture (the per-commit review arm walks commits this fixture does not review), and that refusal is not this suite's subject; the review arm has its own suite in
`tests/test_wl_review_check.py`.

THE --admin BAN THROUGH EXPANSION (review a7b3a36f.2). `ADMIN_CASES` asks a second question of the same world, a green console PR whose plan is ticked: is the refusal the outright ban's (`admin`, its message carries ADMIN_MARK), a refusal further down that only this fixture's unreviewed commits cause (`judged`), or no refusal at all (`allowed`)? Each `admin` row spells `--admin` only through expansion or a command name held in a variable, and each was `judged` or `allowed` before the guard read the walked merge's expanded words and the walk resolved the name: the ban never fired. A control is `judged`, so it proves the walk saw a merge there, not merely that the ban stayed quiet.

IT DRIVES THE LIVE GUARD THROUGH THE DISPATCHER, as every guard suite here does.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness
from rediacc_hooks.guards import block_vm_unverified_push as VMG

HERE = pathlib.Path(__file__).resolve()
DISPATCH = str(HERE.parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_admin_merge"]

# The well-known repo slugs, read from .ci/config/well-known.env by the CI reader, loaded by file like runtmp below (check:ci-literal-sources forbids spelling them).
_WK = importlib.util.spec_from_file_location(
    "well_known_for_suite", HERE.parents[3] / ".ci" / "rediacc_ci" / "well_known.py"
)
if _WK is None or _WK.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/well_known.py is missing" % __file__)
well_known = importlib.util.module_from_spec(_WK)
_WK.loader.exec_module(well_known)
GH_REPO, RENET_REPO = well_known.GH_REPO, well_known.RENET_REPO

_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", HERE.parents[3] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit(
        "%s: .ci/rediacc_ci/runtmp.py is missing; this suite cannot make its run dir" % __file__
    )
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("guard-admin-merge-")

PLAN_MARK = "fails the plan gate"
ADMIN_MARK = "'gh pr merge --admin' is banned"
BRANCH = "0914-1"
PLAN_DONE = "agent/plans/PLAN-fx-done.md"
PLAN_OPEN = "agent/plans/PLAN-fx-open.md"
PLAN_DONE2 = "agent/plans/PLAN-fx-done2.md"
QUEUE_REL = "agent/plans/QUEUE.md"
# A queue at the PR head and a different one in the working tree: no QUEUE.md setting admits a second plan, so neither copy changes the plan gate's answer (agent/plans/PLAN-simple-two-tree-loop.md ruling 4).
QUEUE_TEXT = "# Plan queue\n\n## Settings\n\n```stop-hook\neffort: %s\n```\n\n## Promoted\n\n"
PLANS = {
    PLAN_DONE: "# PLAN-fx-done\nStatus: approved\n\n## Boxes\n- [x] A the first box is finished and ticked\n- [x] B the second box is finished and ticked\n",
    PLAN_OPEN: "# PLAN-fx-open\nStatus: approved\n\n## Boxes\n- [x] A the first box is finished and ticked\n- [ ] B the second box is still open on this branch\n",
    PLAN_DONE2: "# PLAN-fx-done2\nStatus: approved\n\n## Boxes\n- [x] A the first box is finished and ticked\n",
    QUEUE_REL: QUEUE_TEXT % "high",
}

_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Fixture",
    GIT_AUTHOR_EMAIL="fixture@example.invalid",
    GIT_COMMITTER_NAME="Fixture",
    GIT_COMMITTER_EMAIL="fixture@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)


def _git(repo, *args):
    proc = subprocess.run(
        ["git", *args], cwd=str(repo), capture_output=True, text=True, check=False, env=_ENV
    )
    if proc.returncode != 0:
        raise SystemExit("fixture git %s failed in %s: %s" % (args, repo, proc.stderr))
    return proc.stdout.strip()


# The plan gate is the plan-group verdict (merge groups R2), judged between `origin/main` and the PR head and switched by `.ci/config/plan-groups.json` `mode`: advisory prints the rows and refuses nothing, block refuses a lit group with an open box the PR touches.
GROUPS_CONFIG = ".ci/config/plan-groups.json"


def groups_config(mode):
    return json.dumps({"mode": mode, "wiring": ["packages/cli/src/cli.ts"]})


def commit_groups_config(root, mode="advisory"):
    """The mode file committed at HEAD of a world built elsewhere (the VM and two-tree worlds), returning the new HEAD. The gate reads the file at `origin/main` and at the judged head, never the working tree, so a world that only wrote it would fail closed on its absence; with no plan in the world the verdict cannot run, which advisory mode admits."""
    path = pathlib.Path(root) / GROUPS_CONFIG
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(groups_config(mode), encoding="utf-8")
    _git(root, "add", "--", GROUPS_CONFIG)
    _git(root, "commit", "-q", "-m", "chore(ci): the plan-group mode")
    return _git(root, "rev-parse", "HEAD")


def _make_checkout(mode="advisory", plans=None):
    """A checkout on BRANCH: `origin/main` is a seed commit holding the mode file, and the plans are committed on top and published as `origin/<BRANCH>`, so every plan group is new in the PR. The open plan is ticked in the working tree only, which the gate must not count."""
    plans = PLANS if plans is None else plans
    d = pathlib.Path(tempfile.mkdtemp(prefix="checkout-", dir=RUN_TMP))
    _git(d, "init", "-q", "--initial-branch=%s" % BRANCH)
    (d / GROUPS_CONFIG).parent.mkdir(parents=True, exist_ok=True)
    (d / GROUPS_CONFIG).write_text(groups_config(mode), encoding="utf-8")
    _git(d, "add", "--", GROUPS_CONFIG)
    _git(d, "commit", "-q", "-m", "seed")
    _git(d, "update-ref", "refs/remotes/origin/main", "HEAD")
    for rel, text in plans.items():
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        (d / rel).write_text(text, encoding="utf-8")
    _git(d, "add", "--", *plans)
    _git(d, "commit", "-q", "-m", "plans")
    _git(d, "update-ref", "refs/remotes/origin/%s" % BRANCH, "HEAD")
    if PLAN_OPEN in plans:
        (d / PLAN_OPEN).write_text(PLANS[PLAN_OPEN].replace("- [ ]", "- [x]"), encoding="utf-8")
    (d / QUEUE_REL).write_text(QUEUE_TEXT % "low", encoding="utf-8")
    return d


CHECKOUT = _make_checkout()
# Block mode with PLAN_OPEN's group lit (no wire box) and its open box new in the PR: refused whatever the body says.
BLOCK_OPEN = _make_checkout("block")
# Block mode with every plan ticked: nothing to refuse.
BLOCK_DONE = _make_checkout("block", {k: v for k, v in PLANS.items() if k != PLAN_OPEN})
# BLOCK_OPEN with a row of the operational-reason ledger giving PR #7 its reason (review f4b0e9f3.1): the label admits the lit group only beside it.
REASON_LEDGER = "agent/ledgers/operational-reasons.jsonl"
REASON_ROW = json.dumps({"pr": 7, "reason": "fixture: the open box settles after the merge"}) + "\n"
BLOCK_OPEN_REASON = _make_checkout("block", {**PLANS, REASON_LEDGER: REASON_ROW})
# The same row only in the working tree, never pushed: the gate reads the PR head, so it admits nothing (review 74d24f08.1).
BLOCK_OPEN_LOCAL_ROW = _make_checkout("block")
(BLOCK_OPEN_LOCAL_ROW / REASON_LEDGER).parent.mkdir(parents=True, exist_ok=True)
(BLOCK_OPEN_LOCAL_ROW / REASON_LEDGER).write_text(REASON_ROW, encoding="utf-8")


def _with_worktree_mode(root, mode):
    """`root` with the mode file rewritten in the working tree only: the judged revisions keep their committed mode, which is the one the gate must read (review d88036e1.1)."""
    (root / GROUPS_CONFIG).write_text(groups_config(mode), encoding="utf-8")
    return root


# Block committed at both judged refs, advisory only in the working tree: still refused.
BLOCK_OPEN_WT_ADVISORY = _with_worktree_mode(_make_checkout("block"), "advisory")
# Advisory committed at both judged refs, block only in the working tree: the lit open group is not refused.
ADVISORY_WT_BLOCK = _with_worktree_mode(_make_checkout("advisory"), "block")

GH_STUB = r"""#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
if a[:2] == ["pr", "view"]:
    pr = {
        "number": 7,
        "statusCheckRollup": [{"name": "CI Complete", "conclusion": "SUCCESS"}],
        "headRefName": os.environ["FX_HEAD_REF"],
        "body": os.environ.get("FX_BODY", ""),
        "labels": [{"name": n} for n in os.environ.get("FX_LABELS", "").split(",") if n],
    }
    smoke = os.environ.get("FX_SMOKE", "SUCCESS")
    if smoke != "ABSENT":
        pr["statusCheckRollup"].append({"name": "Smoke Test Preview", "conclusion": smoke})
    if os.environ.get("FX_HEAD_OID"):
        pr["headRefOid"] = os.environ["FX_HEAD_OID"]
    if os.environ.get("FX_GH") == "nobody":
        del pr["body"]
    if os.environ.get("FX_GH") == "nolabels":
        del pr["labels"]
    print(json.dumps(pr))
    sys.exit(0)
if a[:2] == ["api", "graphql"]:
    print("0")
    sys.exit(0)
print("[]")
"""
STUB_DIR = pathlib.Path(tempfile.mkdtemp(prefix="stub-", dir=RUN_TMP))
(STUB_DIR / "gh").write_text(GH_STUB, encoding="utf-8")
(STUB_DIR / "gh").chmod(0o755)

MERGE = "gh pr merge 7 --repo %s --rebase --auto" % GH_REPO

CASES = [
    # (name, command, FX_BODY or None for an unreadable body, expected verdict, checkout[, FX_LABELS comma list or None for unreadable labels])
    # Advisory mode: the rows print and nothing is refused, whatever the body names or omits.
    ("advisory: an open plan named", MERGE, "Plan: %s" % PLAN_OPEN, "past", CHECKOUT),
    ("advisory: no Plan line", MERGE, "Prose only.", "past", CHECKOUT),
    ("advisory: an empty body", MERGE, "", "past", CHECKOUT),
    ("advisory: the body cannot be read", MERGE, None, "past", CHECKOUT),
    ("advisory: two plans", MERGE, "Plan: %s, %s" % (PLAN_DONE, PLAN_OPEN), "past", CHECKOUT),
    # Block mode: PLAN_OPEN's group is lit with an open box the PR adds, so the merge is refused; the working-tree tick does not count.
    ("block: a lit group with an open box", MERGE, "Plan: %s" % PLAN_OPEN, "plan", BLOCK_OPEN),
    (
        "block: the body naming another plan changes nothing",
        MERGE,
        "Plan: %s" % PLAN_DONE,
        "plan",
        BLOCK_OPEN,
    ),
    # Merge groups R7: no body line admits a merge.
    (
        "block: an Operational-Reason line admits nothing",
        MERGE,
        "Plan: %s\nOperational-Reason: GitHub cannot rebase this PR" % PLAN_OPEN,
        "plan",
        BLOCK_OPEN,
    ),
    ("block: an unreadable body is refused on the groups", MERGE, None, "plan", BLOCK_OPEN),
    # The open-box escape is the `operational-reason` PR label (ruling ASKED:2026-12-09T11:13Z); each label row has its no-label twin above or below.
    (
        "block: the operational-reason label admits the lit group",
        MERGE,
        "",
        "past",
        BLOCK_OPEN_REASON,
        "operational-reason",
    ),
    (
        "block: the label with no ledger row for the PR refuses",
        MERGE,
        "",
        "plan",
        BLOCK_OPEN,
        "operational-reason",
    ),
    (
        "block: the label with an unpushed ledger row refuses",
        MERGE,
        "",
        "plan",
        BLOCK_OPEN_LOCAL_ROW,
        "operational-reason",
    ),
    ("block: another label admits nothing", MERGE, "", "plan", BLOCK_OPEN, "bug,release"),
    ("block: unreadable labels refuse the lit group", MERGE, "", "plan", BLOCK_OPEN, None),
    (
        "block: an immediate merge with the label is admitted on the groups",
        "gh pr merge 7 --repo %s --rebase" % GH_REPO,
        "",
        "past",
        BLOCK_OPEN_REASON,
        "operational-reason",
    ),
    ("block: every box ticked, unreadable labels", MERGE, "", "past", BLOCK_DONE, None),
    (
        "block: an immediate merge is judged too",
        "gh pr merge 7 --repo %s --rebase" % GH_REPO,
        "Plan: %s" % PLAN_OPEN,
        "plan",
        BLOCK_OPEN,
    ),
    # Control: block mode with every group complete admits.
    ("block: every box ticked", MERGE, "Plan: %s" % PLAN_DONE, "past", BLOCK_DONE),
    ("block: every box ticked, no Plan line", MERGE, "Prose only.", "past", BLOCK_DONE),
    # The mode is the judged revisions', never the working tree's: each pair differs only in the working-tree file, and each verdict follows the commits.
    (
        "mode: committed block, working-tree advisory",
        MERGE,
        "Plan: %s" % PLAN_OPEN,
        "plan",
        BLOCK_OPEN_WT_ADVISORY,
    ),
    (
        "mode: committed advisory, working-tree block",
        MERGE,
        "Plan: %s" % PLAN_OPEN,
        "past",
        ADVISORY_WT_BLOCK,
    ),
    # A submodule PR is not plan-gated, even in block mode.
    (
        "a submodule PR is not plan-gated",
        "gh pr merge 7 --repo %s --rebase --auto" % RENET_REPO,
        "",
        "past",
        BLOCK_OPEN,
    ),
]


_TICKED = "Plan: %s" % PLAN_DONE

ADMIN_CASES = [
    # (name, command, expected verdict); every row runs against the ticked, green PR above.
    ("eval of a split flag", 'X=-; eval "gh pr merge 7 --repo %s $X-admin"' % GH_REPO, "admin"),
    ("a flag spelled by expansion", "A=--adm; gh pr merge 7 --repo %s ${A}in" % GH_REPO, "admin"),
    ("a bash -c payload", 'X=-; bash -c "gh pr merge 7 --repo %s $X-admin"' % GH_REPO, "admin"),
    ("the verb held in a variable", "X=pr; gh $X merge 7 --repo %s --admin" % GH_REPO, "admin"),
    ("a vanished command name", "N=; $N gh pr merge 7 --repo %s --admin" % GH_REPO, "admin"),
    ("a command name that splits", 'N="gh pr"; $N merge 7 --repo %s --admin' % GH_REPO, "admin"),
    ("the eval form the golden records", 'X=--admin; eval "gh pr merge 7 $X"', "admin"),
    # CONTROLS: the same spellings with a flag that is not --admin are judged as merges and get past the ban.
    (
        "eval of a split ordinary flag",
        'X=-; eval "gh pr merge 7 --repo %s $X-auto"' % GH_REPO,
        "judged",
    ),
    ("a vanished name, no --admin", "N=; $N gh pr merge 7 --repo %s --auto" % GH_REPO, "judged"),
    ("a split name, no --admin", 'N="gh pr"; $N merge 7 --repo %s --auto' % GH_REPO, "judged"),
    (
        "the verb held in a variable, no --admin",
        "X=pr; gh $X merge 7 --repo %s --auto" % GH_REPO,
        "judged",
    ),
]


def run(command, body, root=CHECKOUT, head=BRANCH, oid="", argv=None, smoke="SUCCESS", labels=""):
    env = dict(
        os.environ,
        PATH="%s:%s" % (STUB_DIR, os.environ["PATH"]),
        CLAUDE_PROJECT_DIR=str(root),
        FX_HEAD_REF=head,
        # The reviewer's sidecars (TMPDIR/claude-worklist) land in the suite's own run directory, which runtmp removes.
        TMPDIR=tempfile.mkdtemp(prefix="tmp-", dir=RUN_TMP),
    )
    env["FX_SMOKE"] = smoke
    env.pop("FX_HEAD_OID", None)
    if oid:
        env["FX_HEAD_OID"] = oid
    env.pop("FX_GH", None)
    if body is None:
        env["FX_GH"] = "nobody"
    else:
        env["FX_BODY"] = body
    if labels is None:
        env["FX_GH"] = "nolabels"
    else:
        env["FX_LABELS"] = labels
    proc = _harness.run(
        argv or GUARD_ARGV,
        input=json.dumps(
            {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(root)}
        ),
        capture_output=True,
        text=True,
        check=False,
        env=env,
    )
    return proc.returncode, proc.stderr


fails = 0
verdicts = set()
for name, command, body, want, root, *rest in CASES:
    rc, err = run(command, body, root=root, labels=rest[0] if rest else "")
    got = "plan" if (rc != 0 and PLAN_MARK in err) else "past"
    verdicts.add(got)
    ok = got == want
    fails += not ok
    print("%-60s want=%-5s got=%-5s %s" % (name, want, got, "ok" if ok else "*** FAIL ***"))
    if not ok:
        print("    rc=%d stderr: %s" % (rc, err.strip().splitlines()[:3]))

admin_verdicts = set()
for name, command, want in ADMIN_CASES:
    rc, err = run(command, _TICKED)
    got = "admin" if (rc != 0 and ADMIN_MARK in err) else ("judged" if rc != 0 else "allowed")
    admin_verdicts.add(got)
    ok = got == want
    fails += not ok
    print("%-60s want=%-6s got=%-7s %s" % (name, want, got, "ok" if ok else "*** FAIL ***"))
    if not ok:
        print("    rc=%d stderr: %s" % (rc, err.strip().splitlines()[:3]))

# ---- the preview smoke (box M1 of agent/plans/PLAN-preprod-simulation.md, D-merge) ----------
# Each row runs a green, plan-ticked console PR whose only variable is the head's Smoke Test Preview job (`smoke`) and the receipts in its tree. `refused` means the refusal carries PREVIEW_MARK; `passes` means it does not (the merge is still refused further down in this fixture, which is not this suite's subject).
PREVIEW_MARK = "has no green preview smoke"
_syspath_stop = importlib.util.spec_from_file_location(
    "_pv_syspath", HERE.parents[1] / "syspath.py"
)
if _syspath_stop is None or _syspath_stop.loader is None:
    raise SystemExit("%s: syspath.py is missing" % __file__)
_pv_sys = importlib.util.module_from_spec(_syspath_stop)
_syspath_stop.loader.exec_module(_pv_sys)
_pv_sys.on_sys_path(_pv_sys.STOP_DIR)
wps = importlib.import_module("wl_previewsmoke")


def _preview_world(receipt):
    """A fresh checkout and its head sha; `receipt` is None, `match` (a receipt for the head) or `other` (a receipt for another sha)."""
    d = _make_checkout()
    sha = _git(d, "rev-parse", "HEAD")
    if receipt == "match":
        wps.write_receipt(d, sha)
    elif receipt == "other":
        (d / wps.RECEIPT_DIR).mkdir(parents=True)
        (d / wps.receipt_path(d, "0" * 40).relative_to(d)).write_text(
            json.dumps({"head_sha": "0" * 40, "tree": "x"}), encoding="utf-8"
        )
    elif receipt == "stale-tree":
        wps.write_receipt(d, sha)
        doc = json.loads(wps.receipt_path(d, sha).read_text(encoding="utf-8"))
        doc["tree"] = "0" * 40
        wps.receipt_path(d, sha).write_text(json.dumps(doc), encoding="utf-8")
    return d, sha


PREVIEW_CASES = [
    # (name, smoke job conclusion or ABSENT, receipt, expected)
    ("a success job admits", "SUCCESS", None, "passes"),
    ("a skipped job is refused", "SKIPPED", None, "refused"),
    ("a cancelled job is refused", "CANCELLED", None, "refused"),
    ("a failed job is refused", "FAILURE", None, "refused"),
    ("no job and no receipt is refused", "ABSENT", None, "refused"),
    ("no job and a receipt for another sha is refused", "ABSENT", "other", "refused"),
    ("no job and a receipt with another tree is refused", "ABSENT", "stale-tree", "refused"),
    ("no job and a matching receipt admits", "ABSENT", "match", "passes"),
    ("a skipped job and a matching receipt admits", "SKIPPED", "match", "passes"),
]
preview_verdicts = set()
for name, smoke, receipt, want in PREVIEW_CASES:
    world, head_sha = _preview_world(receipt)
    rc, err = run(MERGE, _TICKED, root=world, oid=head_sha, smoke=smoke)
    got = "refused" if (rc != 0 and PREVIEW_MARK in err) else "passes"
    preview_verdicts.add(got)
    ok = got == want
    fails += not ok
    print(
        "%-60s want=%-7s got=%-7s %s"
        % ("preview: " + name, want, got, "ok" if ok else "*** FAIL ***")
    )
    if not ok:
        print("    rc=%d stderr: %s" % (rc, err.strip().splitlines()[:3]))

# ---- the VM receipt (operator ruling ASKED:2026-12-05, worklist #c5ade565 (a)) ------------
# A green, preview-smoked console PR in a world whose plan-group mode is advisory, so the plan gate and the preview admit it and the VM arm is the first that can refuse. The head is the push guard's own console-shaped `world()` with a CLI change; `refused` means the refusal carries VM_MARK, `passes` that it does not (the merge is still refused further down by the review arm, which is not this block's subject).
VM_MARK = "needs a VERIFIED vm:check receipt covering the PR head"
# The arm after the VM one: a head the VM arm admits is refused here, so this line is positive proof the VM arm was passed rather than something else refusing first.
NEXT_ARM_MARK = "fails the per-commit review precondition"


def vm_verdict(rc, err):
    """refused: the VM arm's own refusal; passes: the VM arm admitted and the next arm spoke; other: any refusal or crash that is neither, which no case wants."""
    if rc != 0 and VM_MARK in err:
        return "refused"
    if rc != 0 and NEXT_ARM_MARK in err:
        return "passes"
    return "other"


# Control: a refusal for some other reason must not read as a pass (the old reading counted anything lacking VM_MARK).
if (
    vm_verdict(2, "BLOCKED: something else broke") != "other"
    or vm_verdict(1, "Traceback") != "other"
):
    raise SystemExit("%s: vm_verdict reads a foreign refusal as a verdict" % __file__)


def _vm_world(cli, receipt):
    root = VMG.world(pathlib.Path(tempfile.mkdtemp(prefix="vm-", dir=RUN_TMP)) / "repo", cli=cli)
    # On the branch, after the world's own work commit: the head carries the mode file and the VM arm still judges the work commit's paths (the config is no VM trigger path).
    commit_groups_config(root)
    if receipt:
        VMG.plant_receipt(root)
    return root, VMG._git(root, "rev-parse", "HEAD")


VM_CASES = [
    # (name, CLI touched, receipt planted, head sha sent, expected)
    ("a CLI head with no receipt is refused", True, False, True, "refused"),
    ("a CLI head with a VERIFIED receipt passes", True, True, True, "passes"),
    ("a docs-only head with no receipt passes", False, False, True, "passes"),
    ("an unknown head sha is refused", True, True, False, "refused"),
]
vm_verdicts = set()
for name, cli, has_receipt, sent, want in VM_CASES:
    vm_root, vm_sha = _vm_world(cli, has_receipt)
    rc, err = run(
        MERGE,
        "A VM fixture names no plan.",
        root=vm_root,
        head="1008-1",
        oid=vm_sha if sent else "",
    )
    got = vm_verdict(rc, err)
    vm_verdicts.add(got)
    ok = got == want
    fails += not ok
    print(
        "%-60s want=%-7s got=%-7s %s" % ("vm: " + name, want, got, "ok" if ok else "*** FAIL ***")
    )
    if not ok:
        print("    rc=%d stderr: %s" % (rc, err.strip().splitlines()[:3]))

# ---- two trees (box LT12 of agent/plans/PLAN-two-track-merge-dev.md) ----------------------
# A main checkout on DEV and a linked worktree on LANDING, each branch one reviewed commit past `origin/main` with its review committed in its OWN tree, and the landing record in the common git dir. With the record the review precondition reads the tree that holds the PR's head; a guard reading the session root finds no record of the other tree's commits and refuses. The no-record world keeps the root's reading.
LANDING, DEV = "1120-1", "1121-1"
REVIEWS_MARK = "fails the per-commit review precondition"
REASON_BODY = "A two-tree fixture names no plan."
_SYSPATH_SPEC = importlib.util.spec_from_file_location(
    "_admin_merge_syspath", HERE.parents[1] / "syspath.py"
)
if _SYSPATH_SPEC is None or _SYSPATH_SPEC.loader is None:
    raise SystemExit("%s: syspath.py is missing" % __file__)
_syspath = importlib.util.module_from_spec(_SYSPATH_SPEC)
_SYSPATH_SPEC.loader.exec_module(_syspath)
_syspath.on_sys_path(_syspath.STOP_DIR)
rv = importlib.import_module("wl_review")


def _reviewed_commit(tree, branch, name):
    """One commit on `branch` in `tree`, its review written in the reviewer's own format and committed beside it, and `origin/<branch>` at the result."""
    (tree / name).write_text("a = 1\n", encoding="utf-8")
    _git(tree, "add", "--", name)
    _git(tree, "commit", "-q", "-m", "fix(x): %s" % name)
    sha = _git(tree, "rev-parse", "HEAD")
    review = rv.Review(
        sha=sha,
        subject="fix(x): %s" % name,
        branch=branch,
        reviewed_at="2026-11-20T00:00:00Z",
        model="m",
    )
    target = rv.review_path(tree, branch, sha)
    rv.write_atomic(target, rv.render(review))
    _git(tree, "add", "--", str(target.relative_to(tree)))
    _git(tree, "commit", "-q", "-m", "chore(reviews): record")
    _git(tree, "update-ref", "refs/remotes/origin/%s" % branch, "HEAD")
    return _git(tree, "rev-parse", "HEAD")


def two_trees(record=True):
    """`(main, landing, tips)`: the main checkout on DEV, the landing worktree on LANDING, and each branch's pushed tip."""
    base = pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="world-", dir=RUN_TMP)))
    main, landing = base / "main", base / "landing"
    main.mkdir()
    _git(main, "init", "-q", "--initial-branch=main")
    # The mode file rides the seed, so `origin/main` and both published branch tips carry it and each branch's only commits past main stay the reviewed ones.
    commit_groups_config(main)
    _git(main, "update-ref", "refs/remotes/origin/main", "HEAD")
    _git(main, "branch", LANDING)
    _git(main, "checkout", "-q", "-b", DEV)
    _git(main, "worktree", "add", "-q", str(landing), LANDING)
    tips = {DEV: _reviewed_commit(main, DEV, "dev.py")}
    tips[LANDING] = _reviewed_commit(landing, LANDING, "landing.py")
    if record:
        common = pathlib.Path(_git(main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        (common / "rediacc-landing.json").write_text(
            json.dumps({"path": str(landing), "branch": LANDING}), encoding="utf-8"
        )
    return main, landing, tips


TT_MAIN, TT_LANDING, TT_TIPS = two_trees()
NR_MAIN, NR_LANDING, NR_TIPS = two_trees(record=False)
TT_MERGE = "gh pr merge 7 --repo %s --rebase --auto" % GH_REPO

TWO_TREE_CASES = [
    # (name, root, head, tips, want refused by the review arm, flips under TWO_TREE_DEFECT)
    ("main root merges the landing PR", TT_MAIN, LANDING, TT_TIPS, False, True),
    ("landing root merges the landing PR", TT_LANDING, LANDING, TT_TIPS, False, False),
    ("landing root merges the dev draft", TT_LANDING, DEV, TT_TIPS, False, True),
    ("main root merges the dev draft", TT_MAIN, DEV, TT_TIPS, False, False),
    ("no record: main root merges the sibling's PR", NR_MAIN, LANDING, NR_TIPS, True, False),
]

GUARD_FILE = str(HERE.parent / "block_admin_merge.py")
_ns: dict[str, object] = {}
for _line in pathlib.Path(GUARD_FILE).read_text(encoding="utf-8").split("\n"):
    if _line.startswith("TWO_TREE_DEFECT = "):
        exec(_line, _ns)
TWO_TREE_DEFECT = _ns["TWO_TREE_DEFECT"]
BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "assert src.count(old) == 2, 'the defect no longer applies'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)
BROKEN_ARGV = [
    sys.executable,
    "-c",
    BROKEN_RUNNER % (str(HERE.parents[2]), GUARD_FILE, TWO_TREE_DEFECT, GUARD_FILE),
]

two_tree_verdicts = set()
for tt_name, tt_root, tt_head, tt_tips, tt_want, _flips in TWO_TREE_CASES:
    rc, err = run(TT_MERGE, REASON_BODY, root=tt_root, head=tt_head, oid=tt_tips[tt_head])
    tt_got = rc != 0 and REVIEWS_MARK in err
    two_tree_verdicts.add(tt_got)
    tt_ok = tt_got == tt_want and (tt_got or rc == 0)
    fails += not tt_ok
    print(
        "%-60s want=%-7s got=%-7s %s"
        % (
            "two trees: " + tt_name,
            "refused" if tt_want else "passes",
            "refused" if tt_got else ("passes" if rc == 0 else "other"),
            "ok" if tt_ok else "*** FAIL ***",
        )
    )
    if not tt_ok:
        print("    rc=%d stderr: %s" % (rc, err.strip().splitlines()[:3]))
flipping = [c for c in TWO_TREE_CASES if c[5]]
moved = []
for tt_name, tt_root, tt_head, tt_tips, tt_want, _flips in flipping:
    rc, err = run(
        TT_MERGE, REASON_BODY, root=tt_root, head=tt_head, oid=tt_tips[tt_head], argv=BROKEN_ARGV
    )
    if rc not in (0, 2):
        raise SystemExit("broken-copy runner crashed (rc %d): %s" % (rc, err[-800:]))
    if (rc != 0 and REVIEWS_MARK in err) != tt_want:
        moved.append(tt_name)
if flipping and len(moved) == len(flipping):
    print("TWO_TREE_DEFECT control: %d case(s) flipped to the review refusal" % len(moved))
else:
    print(
        "*** FAIL *** TWO_TREE_DEFECT control: %d of %d case(s) flipped"
        % (len(moved), len(flipping))
    )
    fails += 1

print()
# ANTI-VACUITY: a gate that answered one way on every input compared against a constant.
for label, seen in (
    ("plan-gate", verdicts),
    ("admin-ban", admin_verdicts),
    ("two-tree", two_tree_verdicts),
    ("preview-smoke", preview_verdicts),
    ("vm-receipt", vm_verdicts),
):
    if len(seen) < 2:
        print(
            "*** FAIL *** every %s case got %s: the suite compared the guard against a constant"
            % (label, seen)
        )
        fails += 1
print(
    "%d case(s)"
    % (len(CASES) + len(ADMIN_CASES) + len(PREVIEW_CASES) + len(VM_CASES) + len(TWO_TREE_CASES))
)
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)

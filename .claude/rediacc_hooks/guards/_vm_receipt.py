"""Where the VM receipt is paid (operator ruling ASKED:2026-12-05, worklist #c5ade565 (a)), shared by three guards.

A push of the development branch carried by an open DRAFT console PR needs only the ci:quick receipt, so GitHub CI runs on the draft after every push: `block_vm_unverified_push.draft_deferral` decides that from `push_destinations`, `console_remote` and `open_pr` here. `gh pr ready` (block_premature_ready) and `gh pr merge` (block_admin_merge) then require a VERIFIED vm:check receipt covering the PR head's tree on every side `origin/main..head` touches: `pr_vm_deny` reads it through `pr_vm_refusal`, which judges the head with the push guard's own `judge_commit`, so the push and the PR read one receipt rule.

THE DEFERRED LEGS (agent/plans/PLAN-local-load-github-feed.md R3, box LG5). Under `vm_legs: github` (agent/plans/QUEUE.md `## Settings`) vm:check skips the external legs (the e2e suites on fleets of their own) and records each as deferred in the receipt with the GitHub e2e jobs its area maps to. The ready flip and the merge judge those legs here: `pr_vm_judgement` hands the receipt reader a `stand_in` that reads the PR head's check runs once (`head_job_states`) and asks `vm_tier.stand_in_refusal`: every mapped job green stands in for the leg, a red or unfinished one refuses, and a job that did not run on the head refuses by naming the local leg and its `npm run vm:check -- --commit <sha> --only <leg>` command, so the flip never waits on a job change selection skipped. A `vm_legs: compare` receipt ran its legs locally; a GitHub job red on the head beside a local pass is reported as a note, never a refusal. A check-run read that fails refuses a deferred leg and names its local command.

EVERY GITHUB READ HERE RETRIES a transient fault once (`rediacc_ci.core.gh_retry`, the rule check:ci-gh-retry-reads holds), and a read that still fails answers nothing: the draft deferral then keeps the receipt requirement and the PR head reads as unknown, which refuses. Both directions fail closed.
"""

import importlib
import json
import time

from rediacc_hooks import commit_policy, shellscan, syspath
from rediacc_hooks.wellknown import GH_REPO

PR_BASE = "origin/main"
GH_ATTEMPTS = 2
GH_PAUSE_S = 2
GH_TIMEOUT_S = 20

PR_MESSAGE = (
    "❌ BLOCKED: '%s' of console PR #%s needs a VERIFIED vm:check receipt covering the PR head: %s. "
    "A draft push defers the VM proof to the ready flip and the merge (operator ruling "
    "ASKED:2026-12-05, worklist #c5ade565). Prove the head on the ops VMs from the tree holding "
    "it (`npm run vm:check -- --changed`), then re-run the command."
)

DRAFT_NOTE = (
    "block-vm-unverified-push: `%s` pushes %s, the development branch of open draft PR #%s; "
    "the vm:check receipt is deferred to `gh pr ready` and `gh pr merge` (operator ruling "
    "ASKED:2026-12-05, worklist #c5ade565)."
)


def gh_call(args):
    """(ok, stdout) of `gh <args>`, retried once on a transient fault; (False, why) when it still fails or the retry module will not import."""
    try:
        retry = syspath.import_from_ci("rediacc_ci.core.gh_retry")
    except ImportError as exc:
        return False, "the gh retry module could not import (%s)" % exc
    result = retry.gh(
        args,
        timeout=GH_TIMEOUT_S,
        attempts=GH_ATTEMPTS,
        sleep=lambda _scheduled: time.sleep(GH_PAUSE_S),
    )
    if not result.ok:
        return False, (result.stderr or "").strip()[:200] or "gh exited non-zero"
    return True, result.stdout


def gh_read(args):
    """The stdout of `gh <args>`, retried once on a transient fault; "" when it still fails or the retry module will not import."""
    ok, out = gh_call(args)
    return out if ok else ""


def head_job_states(receipt_mod, head_sha):
    """(`{ci_jobs key: state}`, "") of the check runs GitHub holds for commit `head_sha` (`vm_tier.job_states`), or (None, why) when they cannot be read."""
    ok, out = gh_call(
        [
            "api",
            "--paginate",
            "repos/%s/commits/%s/check-runs?per_page=100" % (GH_REPO, head_sha),
            "--jq",
            ".check_runs[] | {id, name, status, conclusion}",
        ]
    )
    if not ok:
        return None, out
    rows = []
    for line in out.splitlines():
        if not line.strip():
            continue
        row = _json(line)
        if not isinstance(row, dict):
            return None, "a check-run line is not a JSON object: %r" % line[:120]
        rows.append(row)
    return receipt_mod.job_states(rows), ""


def _json(text):
    try:
        return json.loads(text) if text else None
    except ValueError:
        return None


def pr_head(selector):
    """(number, headRefName, headRefOid) of the console PR `selector` names; each "" when gh cannot say (the sha also when it is no full sha)."""
    doc = _json(
        gh_read(
            ["pr", "view", selector, "--repo", GH_REPO, "--json", "number,headRefName,headRefOid"]
        )
    )
    doc = doc if isinstance(doc, dict) else {}
    oid = doc.get("headRefOid")
    oid = oid if isinstance(oid, str) and len(oid) == 40 else ""
    head = doc.get("headRefName")
    return str(doc.get("number") or ""), head if isinstance(head, str) else "", oid


class _StoodIn:
    """The receipt module as `judge_commit` reads it (`chain_for`, `admit`), with `admit` judging every deferred leg through `stand_in`. The head's check runs are read once, on the first receipt that deferred a leg."""

    def __init__(self, receipt_mod, head_sha, read=head_job_states):
        self._mod = receipt_mod
        self._head = head_sha
        self._read = read
        self._states = None
        self._why = ""
        self._done = False
        self.chain_for = receipt_mod.chain_for

    def states(self):
        if not self._done:
            self._states, self._why = self._read(self._mod, self._head)
            self._done = True
        return self._states, self._why

    def stand_in(self, receipt):
        states, why = self.states()
        if states is None:
            return (
                "the GitHub check runs of head %s could not be read (%s), so no job can stand in for the deferred legs; re-run, or prove them locally: %s"
                % (
                    self._head[:12],
                    why,
                    "; ".join("`%s`" % e.get("command") for e in self._mod.deferred_legs(receipt)),
                )
            )
        return self._mod.stand_in_refusal(receipt, states)

    def admit(self, *args, **kwargs):
        return self._mod.admit(*args, stand_in=self.stand_in, **kwargs)


def pr_vm_refusal(root, head_sha, base_ref=PR_BASE):
    """ "" when no VM side is touched by `base_ref..head_sha` or a VERIFIED receipt in the tree `root` covers the head on every touched side, its deferred legs stood in for, else the reason (`pr_vm_judgement`)."""
    return pr_vm_judgement(root, head_sha, base_ref)[0]


def pr_vm_judgement(root, head_sha, base_ref=PR_BASE, read=head_job_states):
    """(refusal, notes): the refusal is "" when no VM side is touched by `base_ref..head_sha` or a VERIFIED receipt in the tree `root` covers the head on every touched side and GitHub stands in for every leg it deferred under `vm_legs=github` (module docstring, THE DEFERRED LEGS), else the reason; the notes name where a `vm_legs=compare` receipt's local legs and GitHub disagree. Fails CLOSED: a missing head sha, a head absent from `root`, a module that will not import, a tree git cannot name and unreadable check runs for a deferred leg each refuse. `read` is the check-run reader, a seam for the tests."""
    # Loaded on use: that guard imports this module, so a top-level import would be a cycle.
    guard = importlib.import_module("rediacc_hooks.guards.block_vm_unverified_push")
    if not head_sha:
        return "the PR head sha (headRefOid) is unknown, so no receipt can be matched to it", []
    if not commit_policy.git(
        ["rev-parse", "-q", "--verify", "%s^{commit}" % head_sha], cwd=str(root)
    ):
        return (
            "the PR head %s is not in %s; fetch it (`git fetch origin`)" % (head_sha[:12], root),
            [],
        )
    try:
        trigger = syspath.import_from_ci(guard.TRIGGER_MOD)
        receipt_mod = syspath.import_from_ci(guard.RECEIPT_MOD)
    except ImportError as exc:
        return "the vm-check trigger or receipt module could not import (%s)" % exc, []
    stood = _StoodIn(receipt_mod, head_sha, read)
    judged = guard.judge_commit(trigger, stood, root, head_sha, base_ref)
    if not judged.tree:
        return "git could not name the tree of the PR head %s" % head_sha[:12], []
    if judged.verdict is None:
        return "", []
    if judged.verdict.ok:
        receipt = judged.verdict.receipt or {}
        if not receipt_mod.compared_legs(receipt):
            return "", []
        states, why = stood.states()
        if states is None:
            return "", [
                "vm_legs=compare: the GitHub check runs of head %s could not be read (%s), so the local legs were compared with nothing"
                % (head_sha[:12], why)
            ]
        return "", [
            "vm_legs=compare: %s" % line
            for line in receipt_mod.compare_disagreements(receipt, states)
        ]
    shown = ", ".join(judged.hits[: guard.HITS_SHOWN])
    if len(judged.hits) > guard.HITS_SHOWN:
        shown += ", ... and %d more" % (len(judged.hits) - guard.HITS_SHOWN)
    return (
        "[%s] %s; tree %s, side(s) %s, base %s, touched: %s"
        % (
            judged.verdict.code,
            judged.verdict.message,
            judged.tree[:12],
            ", ".join(sorted(judged.sides)) or "none",
            judged.base or "unresolved",
            shown,
        ),
        [],
    )


def pr_vm_deny(ev, verb, number, root, head_sha):
    """True, with the refusal written to `ev`, when `pr_vm_judgement` refuses the PR head; the ready and merge guards' one call. Its notes (a `vm_legs=compare` disagreement) are written either way."""
    why, notes = pr_vm_judgement(root, head_sha)
    for note in notes:
        ev.warn("block-vm-receipt: '%s' of console PR #%s: %s" % (verb, number, note))
    if why:
        ev.warn(PR_MESSAGE % (verb, number, why))
    return bool(why)


def push_destinations(root, args):
    """The branch names one push updates, None when any destination is not a branch the guard can name: `--all`, `--mirror`, `--tags`, a glob, a delete, a ref outside `refs/heads/`, or an implicit push under a `push.default` that is not `simple`, `current` or unset."""
    parsed = shellscan.git_push_args(args)
    if any(parsed.on(flag) for flag in ("all", "branches", "mirror", "tags", "delete")):
        return None
    current = commit_policy.current_branch(str(root))
    specs = parsed.operands[1:]
    if not specs:
        mode = commit_policy.git(["config", "--get", "push.default"], cwd=str(root)) or ""
        return [current] if current and mode in ("", "simple", "current") else None
    out = []
    for spec in specs:
        src, colon, dst = spec.lstrip("+").partition(":")
        if "*" in spec or not src:
            return None
        dst = dst if colon else src
        if dst == "HEAD":
            dst = current
        elif dst.startswith("refs/heads/"):
            dst = dst[len("refs/heads/") :]
        elif dst.startswith("refs/"):
            return None
        if not dst:
            return None
        out.append(dst)
    return out


def console_remote(root, args, name):
    """Whether one push sends to the console's GitHub repository: the push URL of the configured remote `name`, or the URL typed as the repository when `name` is ""."""
    parsed = shellscan.git_push_args(args)
    if name:
        url = commit_policy.git(["remote", "get-url", "--push", name], cwd=str(root)) or ""
    else:
        url = parsed.operands[0] if parsed.operands else ""
    return bool(url) and shellscan.gh_repo_name(url) == GH_REPO.lower()


def open_pr(branch):
    """The open console PR whose head is `branch`, as gh lists it, None when there is none or gh cannot answer."""
    rows = _json(
        gh_read(
            [
                "pr",
                "list",
                "--repo",
                GH_REPO,
                "--head",
                branch,
                "--state",
                "open",
                "--json",
                "number,isDraft,headRefName",
            ]
        )
    )
    rows = [r for r in rows or [] if isinstance(r, dict) and r.get("headRefName") == branch]
    return rows[0] if len(rows) == 1 else None

"""`PYTHONPATH=.ci python3 -m rediacc_ci.proof.vm_status -- --pr <n> [--auto]`: the `VM Receipt` commit status of a console PR head (merge-groups design D4, MG6).

WHY A STATUS. The merge needs a VERIFIED vm:check receipt for the head, but a receipt lives on the machine that ran the VMs, so GitHub cannot read it. This verb carries the verdict across: it judges the PR head with `judge_commit`, the one receipt reader the push guard and `_vm_receipt.pr_vm_refusal` use, and posts the commit status `VM Receipt` on that head.

TWO MODES.
- `--pr <n>`: success only when `pr_vm_refusal` accepts the head (no VM side touched, or a VERIFIED receipt covers the head tree on every touched side). A refusal posts NOTHING, prints why and exits 1, so a stale or foreign receipt can never light the check.
- `--pr <n> --auto` (the workflow `ops-vm-receipt.yml`, which has no receipts): success only when the head touches no VM side; otherwise `pending` whose description is the next step, `npm run vm:check -- --changed && PYTHONPATH=.ci python3 -m rediacc_ci.proof.vm_status -- --pr <n>`. It never posts success on a touched head, whatever a local receipt says, and it leaves a success that `--pr` already posted on the same sha: the ready flip starts the workflow again on an unchanged head.

EVERY FAILURE NAMES ITSELF. A `gh` read or write that fails, a head sha that is no full sha, a head absent from the checkout and a status POST that is refused each exit 1 with a line saying which; none is folded into a pending or a success. `--dry-run` reads and judges and prints the status it would post, posting nothing.
"""

from __future__ import annotations

import argparse
import dataclasses
import importlib
import subprocess
import sys
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci import well_known as WK
from rediacc_ci.core import gh_retry

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Sequence

CONTEXT = "VM Receipt"
BASE_REF = "origin/main"
DESCRIPTION_MAX = 140
GH_TIMEOUT_S = 30.0
NEXT_STEP = "npm run vm:check -- --changed && PYTHONPATH=.ci python3 -m rediacc_ci.proof.vm_status -- --pr %s"

Runner = Callable[..., Any]


class StatusError(Exception):
    """A step failed in a way that must not read as a verdict; `main` prints it and exits 1."""


@dataclasses.dataclass(frozen=True)
class Posting:
    """The status to post: `state` is success or pending, `description` is clipped to GitHub's 140 characters."""

    state: str
    description: str


@dataclasses.dataclass(frozen=True)
class Judged:
    """What the one receipt reader found for a head: `refusal` is "" when the head is admitted, `touched` is whether a VM side is touched (an unknown range counts), `tree` and `sides` are as `judge_commit` read them, `receipt_id` is the admitting run ("" when none)."""

    refusal: str
    touched: bool
    tree: str
    sides: tuple[str, ...]
    receipt_id: str


def _clip(text: str) -> str:
    return text if len(text) <= DESCRIPTION_MAX else text[: DESCRIPTION_MAX - 3] + "..."


def _guards(root: pathlib.Path) -> tuple[Any, Any]:
    """(`_vm_receipt`, `block_vm_unverified_push`) imported from `root`'s `.claude`, the code that decides the same question at the ready flip and the merge."""
    paths.on_sys_path(root / ".claude")
    try:
        return (
            importlib.import_module("rediacc_hooks.guards._vm_receipt"),
            importlib.import_module("rediacc_hooks.guards.block_vm_unverified_push"),
        )
    except ImportError as exc:
        raise StatusError("the receipt judge could not import (%s)" % exc) from exc


def judge(root: pathlib.Path, head: str, base_ref: str = BASE_REF) -> Judged:
    """Judge `head` in the checkout `root`: the refusal comes from `pr_vm_refusal`, the touched sides and the receipt from `judge_commit`, so the status and the merge guard read one rule."""
    receipt, guard = _guards(root)
    refusal = receipt.pr_vm_refusal(root, head, base_ref)
    try:
        trigger = guard.syspath.import_from_ci(guard.TRIGGER_MOD)
        receipt_mod = guard.syspath.import_from_ci(guard.RECEIPT_MOD)
    except ImportError as exc:
        raise StatusError(
            "the vm-check trigger or receipt module could not import (%s)" % exc
        ) from exc
    if refusal and not _resolves(root, head):
        # An unreadable head has no tree or sides to report; the refusal already says why.
        return Judged(refusal, True, "", (), "")
    found = guard.judge_commit(trigger, receipt_mod, root, head, base_ref)
    verdict = found.verdict
    receipt_row = getattr(verdict, "receipt", None) or {}
    return Judged(
        refusal,
        bool(found.hits),
        found.tree,
        tuple(sorted(found.sides)),
        str(receipt_row.get("runId") or "") if verdict is not None and verdict.ok else "",
    )


def _resolves(root: pathlib.Path, head: str) -> bool:
    done = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "-q", "--verify", "%s^{commit}" % head],
        capture_output=True,
        text=True,
        check=False,
    )
    return done.returncode == 0


def decide(judged: Judged, number: str, *, auto: bool) -> Posting | None:
    """The status for a judged head, None when nothing may be posted (a `--pr` refusal)."""
    if auto:
        if not judged.refusal and not judged.touched:
            return Posting(
                "success", _clip("no VM side touched by the head; tree %s" % judged.tree[:12])
            )
        return Posting("pending", _clip(NEXT_STEP % number))
    if judged.refusal:
        return None
    if not judged.touched:
        return Posting(
            "success", _clip("no VM side touched by the head; tree %s" % judged.tree[:12])
        )
    return Posting(
        "success",
        _clip(
            "VERIFIED receipt %s; tree %s, sides %s"
            % (judged.receipt_id or "?", judged.tree[:12], ",".join(judged.sides) or "none")
        ),
    )


def head_of(number: str, run: Runner | None) -> str:
    """The head sha of console PR `number`; raises `StatusError` naming the failed read or the malformed sha."""
    got = gh_retry.gh(
        ["pr", "view", number, "--repo", WK.GH_REPO, "--json", "headRefOid", "--jq", ".headRefOid"],
        timeout=GH_TIMEOUT_S,
        runner=run,
    )
    if not got.ok:
        raise StatusError(
            "gh pr view %s failed (rc %s): %s" % (number, got.returncode, got.stderr.strip())
        )
    sha = got.stdout_raw.strip()
    if len(sha) != 40 or any(c not in "0123456789abcdef" for c in sha):
        raise StatusError("gh pr view %s returned no full head sha: %r" % (number, sha[:60]))
    return sha


def standing_state(sha: str, run: Runner | None) -> str:
    """The state of the newest `VM Receipt` status on `sha`, "" when it has none; raises `StatusError` when GitHub does not answer."""
    got = gh_retry.gh(
        [
            "api",
            "repos/%s/commits/%s/status" % (WK.GH_REPO, sha),
            "--jq",
            '[.statuses[] | select(.context == "%s") | .state][0] // ""' % CONTEXT,
        ],
        timeout=GH_TIMEOUT_S,
        runner=run,
    )
    if not got.ok:
        raise StatusError(
            "reading the %s status of %s failed (rc %s): %s"
            % (CONTEXT, sha[:12], got.returncode, got.stderr.strip())
        )
    return got.stdout_raw.strip()


def post(sha: str, posting: Posting, run: Runner | None) -> None:
    """POST the commit status; raises `StatusError` when GitHub refuses it."""
    got = gh_retry.gh(
        [
            "api",
            "--method",
            "POST",
            "repos/%s/statuses/%s" % (WK.GH_REPO, sha),
            "-f",
            "state=%s" % posting.state,
            "-f",
            "context=%s" % CONTEXT,
            "-f",
            "description=%s" % posting.description,
        ],
        timeout=GH_TIMEOUT_S,
        runner=run,
    )
    if not got.ok:
        raise StatusError(
            "posting the %s status on %s failed (rc %s): %s"
            % (CONTEXT, sha[:12], got.returncode, got.stderr.strip())
        )


def main(
    argv: Sequence[str] | None = None,
    *,
    run: Runner | None = None,
    root: pathlib.Path | None = None,
    judge_fn: Callable[[pathlib.Path, str], Judged] | None = None,
) -> int:
    parser = argparse.ArgumentParser(prog="vm_status", description=__doc__.splitlines()[0])
    parser.add_argument("--pr", required=True, help="the console PR number")
    parser.add_argument(
        "--auto",
        action="store_true",
        help="success only for a head touching no VM side, else pending",
    )
    parser.add_argument("--dry-run", action="store_true", help="judge and print, post nothing")
    args = parser.parse_args(list(argv) if argv is not None else None)
    number = str(args.pr)
    if not number.isdigit():
        log.error("--pr must be a PR number, got %r" % number)
        return 2
    tree = root or paths.repo_root()
    try:
        sha = head_of(number, run)
        judged = (judge_fn or judge)(tree, sha)
        posting = decide(judged, number, auto=args.auto)
        if posting is None:
            log.error(
                "PR #%s head %s is refused, no %s status posted: %s"
                % (number, sha[:12], CONTEXT, judged.refusal)
            )
            return 1
        if posting.state == "pending" and standing_state(sha, run) == "success":
            log.info(
                "PR #%s head %s already carries a %s success, left as it is"
                % (number, sha[:12], CONTEXT)
            )
            return 0
        if args.dry_run:
            log.info(
                "dry run: would post %s on %s: %s" % (posting.state, sha[:12], posting.description)
            )
            return 0
        post(sha, posting, run)
    except StatusError as exc:
        log.error("vm_status: %s" % exc)
        return 1
    log.info(
        "posted %s on %s (PR #%s): %s" % (posting.state, sha[:12], number, posting.description)
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""The landing tree's local preview smoke (agent/plans/PLAN-preprod-simulation.md D-merge, box M1).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.preview_smoke_local [--pr N] [--manifest PATH] [--renet-diff PATH]

WHY IT EXISTS. `block_admin_merge` refuses `gh pr merge` unless the PR head has a `success` Smoke Test Preview job. When GitHub created no run for the head (the 2026-11-01 to 2026-11-28 trigger outage), the same preview deploy and smoke run here from the landing tree, and the receipt this writes counts in the job's place.

THE STEPS are the ones ci.yml runs, in order: the preview name from the PR number, `deploy_www --name` (the preview Worker, its D1 and its signer), `preview_keys` (the preview's own secrets), `seed_smoke`, `wait_for_preview_worker` and `.ci/scripts/test/smoke-test-preview.ts`. The first non-zero step stops the run and no receipt is written. The environment is the one the CI steps get (`PREVIEW_NAME_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ACCOUNT_ED25519_PUBLIC_KEY`, `ROOT_EMAIL`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`), supplied through `bws_env exec`. The preview stays until the preview sweep (`ops-cleanup-preview.yml`) removes it, as a CI preview does.

THE RECEIPT is `.ci/cache/preview-smoke/<head sha>.json` in the checkout, `{head_sha, tree, at}`, the schema `wl_previewsmoke.receipt_ok` reads. It is written only when the checkout's HEAD is the PR's head commit and every step exited 0; a receipt for any other commit never exists.

Exit codes: 0 receipt written, 1 a step failed (named on stderr), 2 the PR or the checkout could not be resolved.
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import pathlib
import secrets
import subprocess
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

from rediacc_ci.core import gh_retry
from rediacc_ci.deploy import preview_host

RECEIPT_DIR = ".ci/cache/preview-smoke"

# (argv, env overlay, cwd, capture) -> an object with .returncode and .stdout.
Runner = Callable[..., subprocess.CompletedProcess]


@dataclass
class Step:
    label: str
    argv: list[str]
    env: dict[str, str] = field(default_factory=dict)
    capture: bool = False


def _run(argv, env=None, cwd=None, capture=False):
    return subprocess.run(
        argv,
        cwd=cwd,
        env={**os.environ, **(env or {})},
        capture_output=capture,
        text=True,
        check=False,
    )


def preview_name(pr: int, run: Runner = _run, cwd=None) -> str:
    """The preview's word name for PR `pr`, from the one derivation (rediacc_ci.deploy.preview_name)."""
    proc = run(
        [sys.executable, "-m", "rediacc_ci.deploy.preview_name", "--pr", str(pr)],
        env={"PYTHONPATH": ".ci"},
        cwd=cwd,
        capture=True,
    )
    name = (proc.stdout or "").strip()
    if proc.returncode != 0 or not name:
        raise RuntimeError("the preview name could not be derived (PREVIEW_NAME_KEY set?)")
    return name


def steps(name: str, pr: int, manifest: str, renet_diff: str) -> list[Step]:
    """The CI smoke path as argv rows, in CI's order."""
    py = [sys.executable, "-m"]
    url = preview_host.url(name)
    pyenv = {"PYTHONPATH": ".ci", "PREVIEW_NAME": name, "PR_NUMBER": str(pr), "PREVIEW_URL": url}
    deploy = [*py, "rediacc_ci.deploy.deploy_www", "--name", name]
    if manifest:
        deploy += ["--manifest", manifest]
    if renet_diff:
        deploy += ["--renet-diff", renet_diff]
    return [
        Step("deploy preview worker", deploy, pyenv),
        Step("set preview worker secrets", [*py, "rediacc_ci.deploy.preview_keys"], pyenv),
        Step(
            "seed test data",
            [*py, "rediacc_ci.testrun.seed_smoke"],
            {**pyenv, "ACCOUNT_JWT_SECRET": secrets.token_hex(32)},
            capture=True,
        ),
        Step("wait for preview worker", [*py, "rediacc_ci.deploy.wait_for_preview_worker"], pyenv),
        Step("license smoke test", ["npx", "tsx", ".ci/scripts/test/smoke-test-preview.ts"], pyenv),
    ]


def tree_hash(root, sha: str, run: Runner = _run) -> str:
    proc = run(
        ["git", "-C", str(root), "rev-parse", "--verify", "-q", "%s^{tree}" % sha], capture=True
    )
    return (proc.stdout or "").strip() if proc.returncode == 0 else ""


def write_receipt(root, sha: str, tree: str, now: datetime.datetime | None = None) -> pathlib.Path:
    """The receipt `wl_previewsmoke.receipt_ok` admits: keyed on the head sha and its tree hash."""
    at = (now or datetime.datetime.now(datetime.UTC)).strftime("%Y-%m-%dT%H:%M:%SZ")
    path = pathlib.Path(root) / RECEIPT_DIR / ("%s.json" % sha)
    path.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps({"head_sha": sha, "tree": tree, "at": at}, sort_keys=True)
    path.write_text(body + "\n", encoding="utf-8")
    return path


def _seed_env(out: str) -> dict[str, str]:
    """`SMOKE_TEST_TOKEN` from seed_smoke's `KEY=VALUE` line (it prints it when GITHUB_OUTPUT is unset)."""
    found = {}
    for line in (out or "").splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip() == "SMOKE_TEST_TOKEN":
            found["SMOKE_TEST_TOKEN"] = value.strip()
    return found


def pr_head(pr: str, run: Runner = _run, cwd=None) -> tuple[int, str]:
    """(PR number, head sha) of PR `pr` (the current branch's when empty)."""
    argv = ["gh", "pr", "view", *([pr] if pr else []), "--json", "number,headRefOid,state"]
    # Through gh_retry: a 5xx or connection fault is retried before the run is given up; a 4xx fails at once.
    proc = gh_retry.retry_transient(
        lambda: run(argv, cwd=cwd, capture=True),
        lambda p: None if p.returncode == 0 else (getattr(p, "stderr", "") or "failed"),
    )
    if proc.returncode != 0:
        raise RuntimeError("gh pr view failed")
    doc = json.loads(proc.stdout)
    if doc.get("state") != "OPEN" or not doc.get("headRefOid"):
        raise RuntimeError("the PR is not open or has no head")
    return int(doc["number"]), str(doc["headRefOid"])


def main(argv: Sequence[str] | None = None, run: Runner = _run, root=None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n", maxsplit=1)[0])
    ap.add_argument("--pr", default="")
    ap.add_argument("--manifest", default="workers/www/dist/cli/manifest.json")
    ap.add_argument("--renet-diff", default="")
    args = ap.parse_args(argv)
    root = pathlib.Path(root or ".").resolve()
    try:
        pr, head = pr_head(args.pr, run, root)
        local = run(["git", "-C", str(root), "rev-parse", "HEAD"], capture=True)
        if (local.stdout or "").strip() != head:
            raise RuntimeError(
                "this checkout's HEAD is not the PR head %s: a receipt is only for the commit it ran on"
                % head[:8]
            )
        # The sha alone admits a checkout carrying uncommitted edits, whose smoke would run those edits under the
        # clean head's receipt (review 1f784bda.2). Ignored paths (the receipt directory among them) do not count.
        dirty = run(["git", "-C", str(root), "status", "--porcelain"], capture=True)
        if dirty.returncode != 0:
            raise RuntimeError("git status failed, so the checkout's cleanliness is unknown")
        if (dirty.stdout or "").strip():
            raise RuntimeError(
                "this checkout has uncommitted changes: a receipt is only for the clean commit it ran on\n%s"
                % dirty.stdout.rstrip()
            )
        tree = tree_hash(root, head, run)
        if not tree:
            raise RuntimeError("the head's tree hash could not be read")
        name = preview_name(pr, run, root)
    except (RuntimeError, ValueError, KeyError) as exc:
        print("preview_smoke_local: %s" % exc, file=sys.stderr)
        return 2
    carried: dict[str, str] = {}
    for step in steps(name, pr, args.manifest, args.renet_diff):
        proc = run(step.argv, env={**step.env, **carried}, cwd=root, capture=step.capture)
        if step.label == "seed test data":
            carried.update(_seed_env(proc.stdout or ""))
        if proc.returncode != 0:
            print(
                "preview_smoke_local: step %r exited %d; no receipt"
                % (step.label, proc.returncode),
                file=sys.stderr,
            )
            return 1
    path = write_receipt(root, head, tree)
    print("receipt: %s" % path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

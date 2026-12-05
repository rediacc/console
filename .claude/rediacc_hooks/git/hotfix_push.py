"""The agent's hotfix push to `main`: one predicate, shared by `block_push_to_protected_branch` (pre-bash) and the git-level `pre-push` hook beside this file.

THE RULING (operator, ASKED 2026-12-05, worklist #c5ade565 (b)). When the operator is away, the agent pushes a main hotfix itself after a green ci:quick, with a `Hotfix-Evidence:` trailer naming the failing release run and a ledger row. Before it a `[hotfix]` commit on `main` was admitted by `block_commit_on_main` and the `commit-msg` hook, but its push stayed the operator's `! COMMIT_POLICY_OK=1 git push origin main`.

WHAT IS ADMITTED, every condition read, and any one that cannot be read refused:

  (1) the push sends local `main` to `origin`'s `main` as a fast-forward: the remote tip is an ancestor of the pushed commit, and the range between them holds 1 to `MAX_COMMITS` commits, none a merge;
  (2) every commit in that range is a well-formed `[hotfix]` by `commit_policy.hotfix_ok` (the tag, the trailer, at most `hotfix_max_files` paths), the same check `block_commit_on_main` and `commit-msg` apply at commit time;
  (3) each commit carries exactly one `Hotfix-Evidence:` line, and it names a RUN (a bare run id, or an actions/runs URL of the console repository), or `ASKED:<minute>` when the caller hands over an `asked_ok(minute)` that proves the minute is an operator answer in the session's transcript (operator ruling ASKED 2026-12-05, #de5b8b92). The git-level `pre-push` hook has no transcript and passes none, so an `ASKED:` hotfix is refused there ("pushed by the operator") until a caller that can read the transcript wires a verifier; an unproven minute is refused, and an ASKED commit needs no run lookup;
  (4) a whole ci:quick receipt admits the pushed tree, judged by `block_unverified_push.read_receipt` and `receipt_refusal` (the release entry's reader), run as a process so this file adds no `sys.path` entry;
  (5) each cited run is a completed, red run of `ci.yml` (Console CI) or a `cd-*.yml` workflow, on `main`, of the console repository, whose head commit is in the history of the remote `main` being pushed onto (`gh api`), and `.ci/scripts/ci/ci-trace.py --run <id>` reads it RED.

THE LEDGER. Only the `pre-push` hook appends the row to `agent/ledgers/hotfix-pushes.jsonl` (`record`), because it runs after every pre-bash guard and right before the network: a row written by the guard would record a push that a later guard refused. The guard instead refuses a hotfix push from a repository whose `core.hooksPath` does not carry this hook (`hooks_refusal`), so an admitted push always writes its row. A row that cannot be written refuses the push. A second push of the same commit (a network retry) adds no second row.

INPUTS ARE VALIDATED BEFORE ANY USE. A `Hotfix-Evidence:` value is matched in full against `RUN_ID` or `RUN_URL`, and only the extracted digits ever reach a subprocess, always as one argv element, never through a shell. Refusals quote an evidence value through `repr` and cut it to 80 characters.
"""

from __future__ import annotations

import datetime
import fcntl
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
CONSOLE_ROOT = HERE.parents[2]
CI_TRACE = CONSOLE_ROOT / ".ci" / "scripts" / "ci" / "ci-trace.py"
LEDGER_REL = "agent/ledgers/hotfix-pushes.jsonl"
MAX_COMMITS = 5
# ci-trace's exit code for a run it read RED (`EXIT_RED` there).
TRACE_RED = 1
# Seconds one gh attempt may take; a read makes GH_READ_ATTEMPTS of them with GH_READ_PAUSE_S between, so up to about 32 s before it is refused.
GH_TIMEOUT_S = 15
# The hook's retry budget for a gh read, the same two attempts and 2 s pause `block_push_to_protected_branch._gh_json` uses.
GH_READ_ATTEMPTS = 2
GH_READ_PAUSE_S = 2
TRACE_TIMEOUT_S = 15
RECEIPT_TIMEOUT_S = 15
RED_CONCLUSIONS = frozenset(("failure", "timed_out", "startup_failure"))
WORKFLOW_PATH = re.compile(r"^\.github/workflows/(?:ci|cd-[a-z0-9-]+)\.ya?ml$")
RUN_ID = re.compile(r"^[0-9]{6,20}$")
SHA40 = re.compile(r"^[0-9a-f]{40}$")
EVIDENCE_LINE = re.compile(r"(?im)^[ \t]*Hotfix-Evidence[ \t]*:[ \t]*(.*?)[ \t]*$")


def _load(name: str, path: pathlib.Path):
    cached = sys.modules.get(name)
    if cached is not None:
        return cached
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise SystemExit("hotfix-push: %s is missing" % path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


cp = _load("commit_policy", HERE.parent / "commit_policy.py")
GH_REPO = _load("githook_hotfix_wellknown", HERE.parent / "wellknown.py").GH_REPO
RUN_URL = re.compile(
    r"^https://github\.com/%s/actions/runs/([0-9]{6,20})(?:/attempts/[0-9]{1,4}|/job/[0-9]{1,20})?/?$"
    % re.escape(GH_REPO),
    re.IGNORECASE,
)

# The receipt verdict, run in a child process with `.claude` on its PYTHONPATH: `block_unverified_push` is a package module, and this file is loaded by path from a git hook, which must add no `sys.path` entry. argv carries the root and the tree; stdout is one JSON object.
RECEIPT_PROBE = (
    "import hashlib, json, sys\n"
    "from rediacc_hooks.guards import block_unverified_push as G\n"
    "root, tree = sys.argv[1], sys.argv[2]\n"
    "receipt = G.read_receipt(root, tree)\n"
    "why = G.receipt_refusal(root, tree, receipt)\n"
    "rid = ''\n"
    "if why is None and isinstance(receipt, dict):\n"
    "    digest = hashlib.sha256(json.dumps(receipt, sort_keys=True).encode()).hexdigest()[:16]\n"
    "    rid = '%s@%s#%s' % (str(receipt.get('headTree'))[:12], receipt.get('finishedAt'), digest)\n"
    "print(json.dumps({'refusal': why, 'receipt': rid}))\n"
)


def _quote(value: str) -> str:
    return repr(value[:80])


def _git(args: list[str], repo: str) -> str | None:
    return cp.git(args, cwd=repo)


def run_id_of(evidence: str) -> str:
    """The run id a `Hotfix-Evidence:` value names, "" when it is not a run id or a console actions/runs URL."""
    if RUN_ID.match(evidence):
        return evidence
    match = RUN_URL.match(evidence)
    return match.group(1) if match else ""


def commit_refusal(repo: str, sha: str, cfg: dict, asked_ok=None) -> tuple[str, str]:
    """("", run id) when commit `sha` is a well-formed `[hotfix]` citing one run, ("", "ASKED:<minute>") when it cites an operator answer `asked_ok` proves, else (why not, "")."""
    parents = (_git(["rev-list", "--parents", "-n", "1", sha], repo) or "").split()
    if len(parents) != 2:
        return "`%s` is a merge or a root commit, and a hotfix is one plain commit" % sha[:12], ""
    msg = _git(["log", "-1", "--format=%B", sha], repo)
    paths = _git(["diff-tree", "-r", "--no-commit-id", "--name-only", "--no-renames", sha], repo)
    if msg is None or paths is None:
        return "`%s` cannot be read" % sha[:12], ""
    ok, why = cp.hotfix_ok(msg, [p for p in paths.split("\n") if p], cfg)
    if not ok:
        return "`%s` is not a well-formed [hotfix]: %s" % (sha[:12], why), ""
    cited = EVIDENCE_LINE.findall(msg)
    if len(cited) != 1:
        return "`%s` carries %d `Hotfix-Evidence:` lines, not exactly one" % (
            sha[:12],
            len(cited),
        ), ""
    if cp.EVIDENCE_ASKED.match(cited[0].strip()):
        minute = cited[0].strip()[len("ASKED:") :]
        minute = minute if minute.endswith("Z") else minute + "Z"
        if asked_ok is None:
            return (
                "`%s` cites %s, an `ASKED:` hotfix, which is pushed by the operator: no transcript proof was supplied"
                % (sha[:12], _quote(cited[0])),
                "",
            )
        if not asked_ok(minute):
            return (
                "`%s` cites %s, which no operator answer in this session's transcript proves"
                % (sha[:12], _quote(cited[0])),
                "",
            )
        return "", "ASKED:%s" % minute
    run_id = run_id_of(cited[0])
    if not run_id:
        return (
            "`%s` cites %s, which is not a run id or a %s actions/runs URL; an `ASKED:` hotfix is "
            "pushed by the operator" % (sha[:12], _quote(cited[0]), GH_REPO)
        ), ""
    return "", run_id


def range_refusal(
    repo: str, base: str, tip: str, cfg: dict, asked_ok=None
) -> tuple[str, list[str], list[str]]:
    """("", commits oldest first, distinct evidence: run ids and `ASKED:<minute>` tokens) when `base..tip` is a fast-forward of 1 to MAX_COMMITS hotfix commits, else (why not, [], [])."""
    if not (SHA40.match(base or "") and SHA40.match(tip or "")):
        return "the remote `main` or the pushed commit is not a full commit id", [], []
    if base == tip:
        return "the push carries no commit", [], []
    if _git(["merge-base", "--is-ancestor", base, tip], repo) is None:
        return "the remote `main` `%s` is not an ancestor of `%s`" % (base[:12], tip[:12]), [], []
    listed = _git(["rev-list", "--reverse", "--topo-order", "%s..%s" % (base, tip)], repo)
    commits = [c for c in (listed or "").split("\n") if c]
    if not commits:
        return "the range `%s..%s` cannot be read" % (base[:12], tip[:12]), [], []
    if len(commits) > MAX_COMMITS:
        return (
            "the push carries %d commits, above the hotfix limit of %d"
            % (
                len(commits),
                MAX_COMMITS,
            ),
            [],
            [],
        )
    runs: list[str] = []
    for sha in commits:
        why, run_id = commit_refusal(repo, sha, cfg, asked_ok)
        if why:
            return why, [], []
        if run_id not in runs:
            runs.append(run_id)
    return "", commits, runs


def receipt_refusal(repo: str, tip: str) -> tuple[str, str]:
    """("", receipt id) when a ci:quick receipt admits the tree of `tip`, else (why not, "")."""
    tree = _git(["rev-parse", "--verify", "-q", "%s^{tree}" % tip], repo)
    if not tree:
        return "the tree of `%s` cannot be read" % tip[:12], ""
    env = {k: v for k, v in os.environ.items() if k not in cp.REPO_ENV}
    env["PYTHONPATH"] = str(CONSOLE_ROOT / ".claude")
    try:
        proc = subprocess.run(
            [sys.executable, "-c", RECEIPT_PROBE, repo, tree],
            cwd=repo,
            env=env,
            capture_output=True,
            text=True,
            timeout=RECEIPT_TIMEOUT_S,
            check=False,
        )
        verdict = json.loads(proc.stdout.strip().split("\n")[-1])
    except (OSError, subprocess.SubprocessError, ValueError, IndexError) as exc:
        return "UNCHECKED: the ci:quick receipt could not be judged (%s)" % str(exc)[:160], ""
    if not isinstance(verdict, dict):
        return "UNCHECKED: the ci:quick receipt probe answered no verdict", ""
    if verdict.get("refusal") is not None:
        return "no ci:quick receipt admits tree `%s`: %s" % (
            tree[:12],
            str(verdict["refusal"]).strip()[:400],
        ), ""
    rid = verdict.get("receipt")
    if not isinstance(rid, str) or not rid:
        return "UNCHECKED: the ci:quick receipt was admitted with no id", ""
    return "", rid


def _gh_run(run_id: str) -> tuple[dict | None, str]:
    """(run object, "") from `gh api`, or (None, why not). A transient 5xx is retried within the hook's budget (`rediacc_ci.core.gh_retry.retry_transient`, two attempts, one 2 s pause); a 4xx and the last failure answer at once, and a retry helper that cannot be imported is a refusal, never a one-shot read."""
    try:
        retry = _load("githook_hotfix_syspath", HERE.parent / "syspath.py").import_from_ci(
            "rediacc_ci.core.gh_retry"
        )
    except (ImportError, OSError, SystemExit) as exc:
        return None, "gh_retry could not be imported (%s)" % str(exc)[:120]

    def once():
        try:
            proc = subprocess.run(
                ["gh", "api", "repos/%s/actions/runs/%s" % (GH_REPO, run_id)],
                capture_output=True,
                text=True,
                timeout=GH_TIMEOUT_S,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return 127, "", "gh could not run (%s)" % str(exc)[:120]
        return proc.returncode, proc.stdout, proc.stderr or proc.stdout or ""

    rc, out, err = retry.retry_transient(
        once,
        lambda r: None if r[0] == 0 else (r[2] or "failed"),
        attempts=GH_READ_ATTEMPTS,
        sleep=lambda _scheduled: time.sleep(GH_READ_PAUSE_S),
    )
    if rc != 0:
        said = err.strip().split("\n")[0][:160]
        return None, "gh: %s" % (said or "exit %d" % rc)
    try:
        data = json.loads(out)
    except ValueError:
        return None, "gh returned no JSON"
    return (data, "") if isinstance(data, dict) else (None, "gh returned no run object")


def run_refusal(repo: str, base: str, run_id: str) -> str:
    """ "" when run `run_id` is a completed red Console CI or CD run on `main` whose head is in the history of `base`, and ci-trace reads it RED, else why not."""
    if not RUN_ID.match(run_id):
        return "run id %s is malformed" % _quote(run_id)
    run, why = _gh_run(run_id)
    if run is None:
        return "UNCHECKED: run %s cannot be read (%s)" % (run_id, why)
    if str(run.get("id")) != run_id:
        return "run %s answered as run %s" % (run_id, _quote(str(run.get("id"))))
    path = str(run.get("path") or "").split("@", 1)[0]
    if not WORKFLOW_PATH.match(path):
        return "run %s is a %s run, not Console CI (ci.yml) or a cd-*.yml release" % (
            run_id,
            _quote(path or "(unknown workflow)"),
        )
    if run.get("head_branch") != "main":
        return "run %s ran on %s, not on main" % (run_id, _quote(str(run.get("head_branch"))))
    if run.get("status") != "completed" or run.get("conclusion") not in RED_CONCLUSIONS:
        return "run %s is %s/%s, not a finished red run" % (
            run_id,
            run.get("status"),
            run.get("conclusion"),
        )
    head = str(run.get("head_sha") or "")
    if not SHA40.match(head):
        return "run %s names no head commit" % run_id
    if _git(["merge-base", "--is-ancestor", head, base], repo) is None:
        return "run %s judged `%s`, which is not in the history of the remote `main` `%s`" % (
            run_id,
            head[:12],
            base[:12],
        )
    if not CI_TRACE.is_file():
        return "UNCHECKED: the CI tracer is missing at %s" % CI_TRACE
    try:
        proc = subprocess.run(
            [sys.executable, str(CI_TRACE), "--json", "--run", run_id],
            cwd=repo,
            capture_output=True,
            text=True,
            timeout=TRACE_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return "UNCHECKED: ci-trace could not read run %s (%s)" % (run_id, str(exc)[:120])
    if proc.returncode == 0:
        return "ci-trace reads run %s GREEN, so it is no evidence of a red main" % run_id
    if proc.returncode != TRACE_RED:
        said = (proc.stderr or proc.stdout or "").strip().split("\n")[-1][:160]
        return "UNCHECKED: ci-trace gave no verdict on run %s (rc %d: %s)" % (
            run_id,
            proc.returncode,
            said,
        )
    return ""


def hotfix_refusal(
    repo: str, base: str, tip: str, cfg: dict | None = None, asked_ok=None
) -> tuple[str, dict]:
    """("", facts for the ledger row) when pushing `tip` onto the remote `main` at `base` is the admitted hotfix push, else (why not, {}). Local reads first, the network last."""
    if not repo:
        return "the pushing repository cannot be read", {}
    if cp.superproject(repo):
        return "a submodule's `main` has no hotfix push", {}
    cfg = cfg or cp.load_config(CONSOLE_ROOT)
    why, commits, runs = range_refusal(repo, base, tip, cfg, asked_ok)
    if why:
        return why, {}
    why, receipt = receipt_refusal(repo, tip)
    if why:
        return why, {}
    for run_id in runs:
        if run_id.startswith("ASKED:"):
            continue  # an operator answer, proven by the caller; there is no run to read
        why = run_refusal(repo, base, run_id)
        if why:
            return why, {}
    return "", {"sha": tip, "base": base, "commits": commits, "evidence": runs, "receipt": receipt}


def _carries_hook(where: pathlib.Path) -> bool:
    """True when `where` holds an executable `pre-push` shim that loads `githooks.py`, that `githooks.py` naming this predicate, and this predicate's own file: a directory of empty files named like them writes no row."""
    pre_push = where / "pre-push"
    try:
        shim = pre_push.read_text(encoding="utf-8")
        hooks = (where / "githooks.py").read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return False
    return (
        os.access(pre_push, os.X_OK)
        and "githooks.py" in shim
        and pathlib.Path(__file__).stem in hooks
        and (where / pathlib.Path(__file__).name).is_file()
    )


def hooks_refusal(repo: str) -> str:
    """ "" when `repo`'s `core.hooksPath` carries the `pre-push` hook and this predicate, which write the ledger row, else why not."""
    configured = _git(["config", "--get", "core.hooksPath"], repo)
    if not configured:
        return "`core.hooksPath` is not set here, so no `pre-push` hook would write the ledger row"
    where = pathlib.Path(repo, configured)
    if not _carries_hook(where):
        return "`core.hooksPath` (%s) carries no `pre-push` hook with the hotfix ledger" % _quote(
            configured
        )
    return ""


def utc_stamp() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def record(repo: str, facts: dict, by: str) -> str:
    """Append one ledger row for an admitted hotfix push, "" on success (or when the commit already has its row), else why not."""
    path = pathlib.Path(repo, LEDGER_REL)
    row = dict(facts, at=utc_stamp(), by=by, remote="origin")
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a+", encoding="utf-8") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            handle.seek(0)
            for line in handle:
                try:
                    if json.loads(line).get("sha") == facts.get("sha"):
                        return ""
                except (ValueError, AttributeError):
                    continue
            handle.seek(0, os.SEEK_END)
            handle.write(json.dumps(row, sort_keys=True) + "\n")
    except OSError as exc:
        return "the ledger row cannot be written to %s (%s)" % (LEDGER_REL, exc)
    return ""

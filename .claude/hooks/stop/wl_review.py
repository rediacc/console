#!/usr/bin/env python3
"""Per-commit review: every commit on the live branch gets a haiku review, recorded as one line of `agent/reviews/<branch>/clean.jsonl` when nothing is left to do and as `agent/reviews/<branch>/<sha40>.md` otherwise (agent/plans/PLAN-per-commit-review.md, agent/plans/PLAN-clean-review-ledger.md).

WHY. The operator ruled on 2026-10-02 that a per-commit haiku review through a Claude Code hook replaces the PR-level Claude review: the Claude GitHub app is uninstalled, and a whole PR is too big to review in one pass. One commit is a diff a small model can read end to end.

THE FLOW. A `git commit` (or rebase, cherry-pick, merge, revert, pull) in any Bash call fires the post-bash member `.claude/hooks/post-bash/review_commit.py`. It asks `uncovered()` which commits of the branch have no review, takes the per-sha lock for up to `max_spawn_per_trigger` of them and starts this file as a DETACHED child for each (`--run`). The child reads the
commit from the object store, calls haiku with a JSON schema and no tools, validates every finding's anchor against the diff and writes the review file atomically, or appends the ledger line for a verdict `ledger_eligible` accepts. It never runs `git add`: the index is shared, and the file rides the session's next commit or `worklist.py --review-commit`.

NOTHING HERE DEPENDS ON THE STOP HOOK, which the operator disabled on 2026-10-02. Three readers enforce and surface the record without it: the pre-bash guard `block_push_with_unrecorded_reviews` refuses a push while a commit is unreviewed, a review is unrecorded or a blocking finding is open (at or above `block_at`, or of class `security` at any severity, `finding_blocks`); the post-bash member reports each finished review on the session's next Bash call; and SessionStart prints `session_start_line()`. The Stop hook's `commit-review` keys
read the same `branch_state()` when it is switched back on.

SEALED. Every knob is in `.ci/config/commit-review.json`; the only environment reads are the temp directory and the two recursion guards, so a stray export cannot retune a review.

THE CHILD RUNS NO HOOKS OF THIS REPO. `claude -p` fires the project's hooks when its cwd is inside the repo, so the call runs in `<TMP>/claude-worklist/.review` with `STOPHOOK_CHILD=1` (the Stop hook's own recursion guard) and `COMMIT_REVIEW_CHILD=1` (this feature's), and `--tools ""`, exactly as `wl_judge` does.
"""

from __future__ import annotations

import collections
import contextlib
import dataclasses
import datetime
import hashlib
import importlib.util
import itertools
import json
import keyword
import os
import pathlib
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import time

import wl_common
import wl_models
import wl_store

HERE = pathlib.Path(__file__).resolve().parent
CONSOLE_ROOT = HERE.parents[2]
CONFIG_REL = ".ci/config/commit-review.json"
REVIEWS_REL = "agent/reviews"
SELF = HERE / "wl_review.py"
WORKLIST = HERE / "worklist.py"

DEFAULTS = {
    "budget_usd": 0.3,
    "timeout_s": 240,
    "max_concurrent": 2,
    "slot_wait_s": 900,
    "max_spawn_per_trigger": 5,
    "max_uncovered_scan": 20,
    "diff_cap_bytes": 80000,
    "block_at": "high",
    "review_epoch": "",
    "retention_days": 14,
    "review_skip_globs": [],
}

SEVERITIES = ("high", "medium", "low")
SEV_RANK = {"high": 3, "medium": 2, "low": 1}
BUMPS = ("none", "patch", "minor", "major")
KINDS = ("bug", "feature", "docs", "ci")
TRIGGER_SUBS = frozenset({"commit", "rebase", "cherry-pick", "merge", "revert", "pull", "am"})
ANCHOR_SLACK = 8
CLAIM_MAX = 600
WHY_MAX = 200
MAX_FINDINGS = 8
# A reviewer that failed this many times no longer blocks a push: the failure is recorded in the file and named in every surfacing, but a model outage is a broken environment, not a verdict, and the push guard fails open on those.
FAIL_OPEN_AFTER = 2
SPAWN_GRACE_S = 15

SHA40 = re.compile(r"^[0-9a-f]{40}$")
ISOZ = r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z"
ME8 = r"[0-9a-f]{8}"
ORACLE_SIGNER = "oracle"
RESOLUTION_RES = (
    ("open", re.compile(r"^open$")),
    ("fixed", re.compile(r"^fixed ([0-9a-f]{40}) \| (%s) (%s)$" % (ME8, ISOZ))),
    # `oracle` signs a claim the existence oracle refuted at review time (apply_existence_oracle); a person signs with their session's me8.
    (
        "not-a-bug",
        re.compile(r"^not-a-bug \| (.{20,}) \| (%s|%s) (%s)$" % (ME8, ORACLE_SIGNER, ISOZ)),
    ),
    # LEGACY: `deferred` is retired as a new resolution (agent/plans/PLAN-deferred-findings-block-merge.md D1). The parser still reads it so merged history stays well formed, and every reader of the judged branch refuses it at any severity.
    ("deferred", re.compile(r"^deferred #([0-9a-f]{6,16}) \| (%s) (%s)$" % (ME8, ISOZ))),
    # The one escape (D3): an operator-ruled waiver, written only by the mark verb after it checks the item, its operator-only triage and the AskUserQuestion answer at the `ASKED:` minute.
    (
        "waived",
        re.compile(
            r"^waived #([0-9a-f]{6,16}) ASKED:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z \| (%s) (%s)$"
            % (ME8, ISOZ)
        ),
    ),
)
RESOLUTION_BY_KIND = dict(RESOLUTION_RES)
RESOLUTION_GRAMMAR = "open | fixed <sha40> | not-a-bug | <evidence> | waived #<item> ASKED:<YYYY-MM-DDTHH:MM>Z (legacy: deferred #<item>), each signed `| <me8> <isoZ>`"
VERDICT_RE = re.compile(
    r"^(findings|clean|skipped \((?:gitlink-only|no-review|record-only)\)|failed \([^()\n]{1,200}\))$"
)
FINDING_HEAD = re.compile(r"^### ([0-9a-f]{8})\.(\d+) \[(high|medium|low)\] (\S.*):(\d+)$")
HEADER_KEYS = (
    "Commit",
    "Repo",
    "Branch",
    "Parent",
    "Patch-Id",
    "Reviewed-At",
    "Model",
    "Cost",
    "Diff",
    "Unreviewed",
    "Verdict",
    "Attempt",
    "Labels",
    "Dropped",
    "Body-Sig",
)
BRANCH_SLUG = re.compile(r"[^A-Za-z0-9._-]+")
# Headers a record written before they existed lacks; parse() accepts their absence. `Cost` arrived 2026-10-03 (operator: each record carries the review model's cost), after 112 records on 0930-1 were already on main.
OPTIONAL_HEADERS = ("Cost",)
COST_NONE = "(none)"
COST_RE = re.compile(r"^\$(\d+\.\d{4}) USD, (\d+) call\(s\), (\d+\.\d)s$")

# THE CLEAN LEDGER (agent/plans/PLAN-clean-review-ledger.md D1, D2). A verdict that leaves nothing to do (clean or skipped, no finding, the whole diff seen, nothing dropped) is one JSON line in `agent/reviews/<branch>/clean.jsonl` instead of a tracked file; every other verdict stays `<sha40>.md`, and for any sha a `.md` beats a ledger line.
LEDGER_NAME = "clean.jsonl"
LEDGER_V = 1
LEDGER_VERDICTS = (
    "clean",
    "skipped (gitlink-only)",
    "skipped (no-review)",
    "skipped (record-only)",
)
LEDGER_KEYS = frozenset(
    (
        "attempt",
        "branch",
        "cost",
        "diff",
        "labels",
        "model",
        "parent",
        "patch_id",
        "repo",
        "reviewed_at",
        "sha",
        "subject",
        "v",
        "verdict",
    )
)
# Keys D1 makes constant (false, empty, zero, none), so a line that carries one is malformed rather than ignored.
LEDGER_CONSTANT_KEYS = ("body_sig", "dropped", "findings", "truncated", "unreviewed")

PROMPT = """You review ONE git commit of the rediacc console monorepo. You see only its message and diff. Report defects this commit INTRODUCES or EXPOSES, nothing else.
Severity:
high = on the changed path it will produce wrong behaviour, data loss, a security hole, a broken build or a CI gate that can no longer fail;
medium = a real bug only on an edge path, changed behaviour with no test, or a comment that states the wrong behaviour;
low = anything else worth a line.
Style and naming are never above low, and neither is anything in prose (plans, notes, generated ledgers, Markdown). Do not speculate about code you cannot see. The diff shows changed lines with a few lines of context, so imports, definitions and declarations usually sit OUTSIDE it: never claim a name is undefined, not imported, missing or a typo because you cannot see its definition here, only when the diff itself removes or renames it. Quote code only as it appears in the diff, character for character. Every finding names a file from this diff and a line number in the NEW version of that file. The claim must say what goes wrong and when, in one sentence a reviewer can check. If the commit only moves or renames text, answer clean. Give every finding a class: doc-contradicts-code (a comment, docstring or message says what the code does not do), missing-control-test (a change with no test, or a test that cannot fail), swallowed-error (a failure is dropped or turned into a pass), seam-not-restored (a patched seam, env var or global leaks into later code), security (a defect from the SECURITY CHECKLIST below), or other. A "Prior on this file" line is a base rate of what earlier reviews fixed or refuted there: it never replaces a defect you can see in the diff, and it is no reason to report one. Also classify the commit for release labels: bump none (no user-facing change), patch, minor (new capability), major (only recommend); kind from bug, feature, docs, ci.

%(prior)sCOMMIT MESSAGE:
%(message)s

STAT:
%(stat)s

DIFF (may be truncated; truncated files: %(truncated)s):
%(diff)s
"""

# The finding classes the schema offers, ending in `other`. The one list is wl_reviewclass.CLASS_NAMES; test_wl_review_history pins the two together (the schema is built at import, before that module is on the path).
FINDING_CLASSES = (
    "doc-contradicts-code",
    "missing-control-test",
    "swallowed-error",
    "seam-not-restored",
    "security",
    "other",
)

# The class whose every open finding blocks, whatever its severity (operator ruling 2026-11-19, worklist #bbd0f487): finding_blocks is the one test, read by branch_state (and through it --check, the push guard and the Stop hook) and by surface_new.
SECURITY_CLASS = "security"


def finding_blocks(finding, block_rank):
    """True when an OPEN finding refuses the push: its severity is at or above `block_at`, or its class is `security` at any severity."""
    return finding.klass == SECURITY_CLASS or SEV_RANK[finding.severity] >= block_rank


SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["verdict", "findings", "labels"],
    "properties": {
        "verdict": {"type": "string", "enum": ["findings", "clean"]},
        "findings": {
            "type": "array",
            "maxItems": MAX_FINDINGS,
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["severity", "file", "line", "claim", "class"],
                "properties": {
                    "severity": {"type": "string", "enum": list(SEVERITIES)},
                    "file": {"type": "string"},
                    "line": {"type": "integer", "minimum": 1},
                    "claim": {"type": "string", "maxLength": CLAIM_MAX},
                    "class": {"type": "string", "enum": list(FINDING_CLASSES)},
                },
            },
        },
        "labels": {
            "type": "object",
            "additionalProperties": False,
            "required": ["bump", "kind", "why"],
            "properties": {
                "bump": {"type": "string", "enum": list(BUMPS)},
                "kind": {"type": "array", "items": {"type": "string", "enum": list(KINDS)}},
                "why": {"type": "string", "maxLength": WHY_MAX},
            },
        },
    },
}


# --------------------------------------------------------------------------- config and paths


def load_config(root=None):
    cfg = dict(DEFAULTS)
    path = pathlib.Path(root or CONSOLE_ROOT) / CONFIG_REL
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        doc = {}
    if isinstance(doc, dict):
        cfg.update({k: v for k, v in doc.items() if k in DEFAULTS})
    if cfg.get("block_at") not in SEV_RANK:
        cfg["block_at"] = "high"
    # Not a config key: the model id is WK_CLAUDE_HAIKU_MODEL in .ci/config/well-known.env, the one place an upgrade edits (the Stop-hook judge reads it too).
    cfg["model"] = wl_models.haiku_model()
    return cfg


def state_dir():
    """`<TMP>/claude-worklist/reviews`: locks, slots, logs and the per-session surfacing marks. The same temp root the worklist uses (wl_core.worklist_for)."""
    d = (
        pathlib.Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
        / "claude-worklist"
        / "reviews"
    )
    for sub in ("locks", "slots", "logs", "seen"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    return d


def branch_slug(branch):
    return BRANCH_SLUG.sub("-", (branch or "").strip()).strip("-.")


def branch_dir(root, branch):
    return pathlib.Path(root) / REVIEWS_REL / branch_slug(branch)


def review_path(root, branch, sha):
    return branch_dir(root, branch) / ("%s.md" % sha)


def ledger_path(root, branch):
    return branch_dir(root, branch) / LEDGER_NAME


def git(repo, *args, stdin=None, timeout=30):
    """(rc, stdout) of one git call; rc 127 when git could not run.

    `--no-optional-locks` is load-bearing: every call here is a read, and a plain `git status` (branch_state asks one on every Stop hook, push guard and `--status`) opportunistically rewrites `.git/index` when its stat data is stale, which takes `.git/index.lock`. A `git cherry-pick a b` or a `git commit` of the lead running at that moment dies with `Unable to create '.git/index.lock': File exists` (worklist #65b47fef). The reviewer and the post-bash trigger issue no index-taking call, so this closes the one that is left."""
    if stdin is None:
        import wl_core

        if wl_core.git_cacheable(args):
            # GIT ANSWERS KEYED ON HEAD (wl_core.git_run): branch_state asks the same read-only questions on every stop.
            got = wl_core.git_run(repo, args, timeout=timeout, opts=("--no-optional-locks",))
            return (127, "") if got is None else (got[0], wl_core.git_text(got[1]))
    try:
        done = subprocess.run(
            ["git", "--no-optional-locks", "-C", str(repo), *args],
            input=stdin,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return 127, ""
    return done.returncode, done.stdout


def git_out(repo, *args, **kw):
    rc, out = git(repo, *args, **kw)
    return out.strip() if rc == 0 else ""


def repo_label(console_root, repo):
    """`console` for the console itself, else the path relative to it (`private/account`)."""
    console_root = pathlib.Path(os.path.realpath(console_root))
    repo = pathlib.Path(os.path.realpath(repo))
    if repo == console_root:
        return "console"
    try:
        return str(repo.relative_to(console_root))
    except ValueError:
        return str(repo)


def repo_from_label(console_root, label):
    if label in ("", "console"):
        return pathlib.Path(console_root)
    path = pathlib.Path(label)
    path = path if path.is_absolute() else pathlib.Path(console_root) / path
    # A review recorded in a lease names the lease's tree (`.claude/worktrees/<id>/<repo>`); once the lease lands and gc removes it, the same repository is the main checkout's (2026-12-21: findings 5ce8ef5c.1 and 971500d4.1 of lease d778be9d-1682 could not be closed after its landing).
    parts = path.parts
    if not path.exists() and ".claude" in parts:
        i = parts.index(".claude")
        if parts[i + 1 : i + 2] == ("worktrees",) and len(parts) > i + 3:
            moved = pathlib.Path(console_root).joinpath(*parts[i + 3 :])
            if moved.exists():
                return moved
    return path


def one_label_per_repo(console_root, labels):
    """[(label, repository)] with each repository once, under its own label rather than that of a lease. Records of collected leases all resolve to the main checkout's submodule, and one commit there was asked for once per lease (2026-12-27: 24 times)."""
    out: dict[pathlib.Path, tuple[str, pathlib.Path]] = {}
    for label in sorted(labels, key=lambda name: (".claude" in pathlib.Path(name).parts, name)):
        repo = repo_from_label(console_root, label)
        out.setdefault(repo.resolve(), (label, repo))
    return list(out.values())


def current_branch(repo):
    """The branch HEAD is on; during a rebase the branch being rebased; "" on any other detached HEAD."""
    name = git_out(repo, "symbolic-ref", "--short", "-q", "HEAD")
    if name:
        return name
    gitdir = git_out(repo, "rev-parse", "--absolute-git-dir")
    for sub in ("rebase-merge", "rebase-apply"):
        head = pathlib.Path(gitdir or "/nonexistent") / sub / "head-name"
        with contextlib.suppress(OSError):
            ref = head.read_text(encoding="utf-8").strip()
            if ref.startswith("refs/heads/"):
                return ref[len("refs/heads/") :]
    return ""


def now_iso(now=None):
    stamp = datetime.datetime.fromtimestamp(now if now is not None else time.time(), datetime.UTC)
    return stamp.strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_iso(text):
    try:
        return datetime.datetime.fromisoformat(str(text))
    except ValueError:
        return None


# --------------------------------------------------------------------------- the file format (section 2)


@dataclasses.dataclass
class Finding:
    id: str
    severity: str
    file: str
    line: int
    anchor: str
    claim: str
    resolution: str = "open"
    # The review class (wl_reviewclass.CLASS_NAMES) the reviewer gave the finding, "" for a record written before B6. Not covered by body_sig, so old records verify unchanged.
    klass: str = ""

    def resolution_kind(self):
        for kind, rx in RESOLUTION_RES:
            if rx.match(self.resolution):
                return kind
        return ""

    def deferred_item(self):
        m = RESOLUTION_BY_KIND["deferred"].match(self.resolution)
        return m.group(1) if m else ""

    def oracle_refuted(self):
        """True when the existence oracle, not a person, closed this finding."""
        m = RESOLUTION_BY_KIND["not-a-bug"].match(self.resolution)
        return bool(m and m.group(2) == ORACLE_SIGNER)


@dataclasses.dataclass
class Review:
    sha: str
    subject: str = ""
    repo: str = "console"
    branch: str = ""
    parent: str = "(root)"
    patch_id: str = "(none)"
    reviewed_at: str = ""
    model: str = ""
    # The review model's spend: None when no model call was made (a skipped commit) or the CLI reported no cost; else {"usd": float, "calls": int, "seconds": float}.
    cost: dict | None = None
    diff_bytes: int = 0
    diff_files: int = 0
    truncated: bool = False
    unreviewed: list = dataclasses.field(default_factory=list)
    verdict: str = "clean"
    attempt: int = 1
    labels: dict | None = None
    dropped: int = 0
    findings: list = dataclasses.field(default_factory=list)
    body_sig: str = ""

    @property
    def sha8(self):
        return self.sha[:8]

    def finished(self):
        return not self.verdict.startswith("failed")


# The AWS key-id shape check:ci-tracked-credentials reds on (scripts/gates/check-tracked-credentials.ts AWS_RE). Review records are committed to a public repository, and a reviewer quotes what the diff shows: a rotation manifest's key ids reached agent/reviews on 2026-11-10 and reddened the gate. A claim keeps the last four characters, enough to tell keys apart.
_AWS_KEY_ID = re.compile(r"\b(AKIA|ASIA|AIDA|AROA)[0-9A-Z]{12}([0-9A-Z]{4})\b")


def normalise_claim(text, cap=CLAIM_MAX):
    text = str(text or "").replace("\u2014", "--").replace("\u2013", "--")
    text = re.sub(r"\s+", " ", text).strip()
    text = _AWS_KEY_ID.sub(r"\1...\2", text)
    return text[:cap]


def body_sig(findings):
    """sha256[:16] over `id|severity|file|line|anchor|claim` per finding. Resolution lines are NOT covered, so marking a finding never re-signs the file; a hand edit of a severity or a claim does not match any more."""
    canon = "\n".join(
        "%s|%s|%s|%s|%s|%s" % (f.id, f.severity, f.file, f.line, f.anchor, f.claim)
        for f in findings
    )
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()[:16]


def _labels_text(labels):
    if not labels:
        return "(none)"
    kinds = ",".join(labels.get("kind") or []) or "none"
    why = normalise_claim(labels.get("why", ""), WHY_MAX) or "-"
    return "bump=%s kind=%s why=%s" % (labels.get("bump", "none"), kinds, why)


LABELS_RE = re.compile(r"^bump=(none|patch|minor|major) kind=([a-z,]+) why=(.*)$")


def _parse_labels(text):
    if text == "(none)":
        return None
    m = LABELS_RE.match(text)
    if not m:
        raise ValueError("Labels: is not `bump=<b> kind=<k,...> why=<text>` or `(none)`")
    kinds = [] if m.group(2) == "none" else m.group(2).split(",")
    if any(k not in KINDS for k in kinds):
        raise ValueError("Labels: kind %r is not one of %s" % (m.group(2), ",".join(KINDS)))
    return {"bump": m.group(1), "kind": kinds, "why": m.group(3)}


def _cost_text(cost):
    if not cost:
        return COST_NONE
    return "$%.4f USD, %d call(s), %.1fs" % (
        float(cost.get("usd") or 0.0),
        int(cost.get("calls") or 0),
        float(cost.get("seconds") or 0.0),
    )


def _parse_cost(text):
    if text in (None, COST_NONE):
        return None
    m = COST_RE.match(text)
    if not m:
        raise ValueError("Cost: is not `$<usd> USD, <n> call(s), <s>s` or `(none)`")
    return {"usd": float(m.group(1)), "calls": int(m.group(2)), "seconds": float(m.group(3))}


def render(review):
    """The canonical text of a review. `parse(render(r))` round-trips."""
    review.body_sig = body_sig(review.findings)
    subject = normalise_claim(review.subject, 160) or "(no subject)"
    lines = [
        "# Review %s: %s" % (review.sha8, subject),
        "",
        "Commit: %s" % review.sha,
        "Repo: %s" % review.repo,
        "Branch: %s" % review.branch,
        "Parent: %s" % review.parent,
        "Patch-Id: %s" % review.patch_id,
        "Reviewed-At: %s" % review.reviewed_at,
        "Model: %s" % (review.model or "(none)"),
        "Cost: %s" % _cost_text(review.cost),
        "Diff: %d bytes, %d files, truncated: %s"
        % (review.diff_bytes, review.diff_files, "yes" if review.truncated else "no"),
        "Unreviewed: %s" % (", ".join(review.unreviewed) or "(none)"),
        "Verdict: %s" % review.verdict,
        "Attempt: %d" % review.attempt,
        "Labels: %s" % _labels_text(review.labels),
        "Dropped: %d" % review.dropped,
        "Body-Sig: %s" % review.body_sig,
        "",
        "## Findings",
        "",
    ]
    if not review.findings:
        lines += ["(none)", ""]
    for f in review.findings:
        lines += [
            "### %s [%s] %s:%d" % (f.id, f.severity, f.file, f.line),
            "Anchor: %s" % f.anchor,
            "Claim: %s" % f.claim,
            *(["Class: %s" % f.klass] if f.klass else []),
            "Resolution: %s" % f.resolution,
            "",
        ]
    return "\n".join(lines).rstrip("\n") + "\n"


def _class_names():
    """The finding classes (wl_reviewclass.CLASS_NAMES, `other` last), imported lazily like the other stop-hook helpers."""
    import wl_reviewclass

    return wl_reviewclass.CLASS_NAMES


class MalformedReviewError(ValueError):
    """A review file that does not parse. `line` is the 1-based line the parser stopped at (0 when it is the file as a whole)."""

    def __init__(self, msg, line=0, sha=""):
        super().__init__(msg)
        self.line = line
        # The sha a malformed ledger line names, when that much of it parses; "" otherwise.
        self.sha = sha


def parse(text):
    """A `Review` from file text, or `MalformedReviewError`. Strict: an unknown header, a bad Resolution grammar or a Body-Sig mismatch is malformed, because each is what a hand edit looks like."""
    lines = text.split("\n")
    if not lines or not lines[0].startswith("# Review "):
        raise MalformedReviewError("the first line is not `# Review <sha8>: <subject>`", 1)
    title = lines[0][len("# Review ") :]
    sha8, _, subject = title.partition(": ")
    headers = {}
    i = 1
    while i < len(lines) and lines[i].strip() == "":
        i += 1
    while i < len(lines) and lines[i].strip() != "":
        key, sep, value = lines[i].partition(": ")
        if not sep or key not in HEADER_KEYS:
            raise MalformedReviewError("unknown header line %r" % lines[i][:80], i + 1)
        if key in headers:
            raise MalformedReviewError("header %s appears twice" % key, i + 1)
        headers[key] = value
        i += 1
    missing = [k for k in HEADER_KEYS if k not in headers and k not in OPTIONAL_HEADERS]
    if missing:
        raise MalformedReviewError("missing header(s): %s" % ", ".join(missing))
    sha = headers["Commit"]
    if not SHA40.match(sha) or sha[:8] != sha8:
        raise MalformedReviewError("Commit: is not the 40-hex sha the title names", 0)
    diff = re.match(r"^(\d+) bytes, (\d+) files, truncated: (yes|no)$", headers["Diff"])
    if not diff:
        raise MalformedReviewError("Diff: is not `<n> bytes, <n> files, truncated: yes|no`")
    if not VERDICT_RE.match(headers["Verdict"]):
        raise MalformedReviewError("Verdict: %r is not a known verdict" % headers["Verdict"])
    try:
        labels = _parse_labels(headers["Labels"])
        cost = _parse_cost(headers.get("Cost"))
        attempt = int(headers["Attempt"])
        dropped = int(headers["Dropped"])
    except ValueError as exc:
        raise MalformedReviewError(str(exc)) from None
    review = Review(
        sha=sha,
        subject=subject,
        repo=headers["Repo"],
        branch=headers["Branch"],
        parent=headers["Parent"],
        patch_id=headers["Patch-Id"],
        reviewed_at=headers["Reviewed-At"],
        model=headers["Model"],
        cost=cost,
        diff_bytes=int(diff.group(1)),
        diff_files=int(diff.group(2)),
        truncated=diff.group(3) == "yes",
        unreviewed=[] if headers["Unreviewed"] == "(none)" else headers["Unreviewed"].split(", "),
        verdict=headers["Verdict"],
        attempt=attempt,
        labels=labels,
        dropped=dropped,
        body_sig=headers["Body-Sig"],
    )
    while i < len(lines) and lines[i].strip() == "":
        i += 1
    if i >= len(lines) or lines[i] != "## Findings":
        raise MalformedReviewError("no `## Findings` section", i + 1)
    i += 1
    body = [(n + 1, ln) for n, ln in enumerate(lines) if n >= i and ln.strip() != ""]
    if body and body[0][1] == "(none)":
        body = body[1:]
        if body:
            raise MalformedReviewError("text after `(none)`", body[0][0])
    while body:
        # `Class:` sits between Claim and Resolution and is optional: a record written before B6 has the four-line shape.
        width = 5 if len(body) >= 5 and body[3][1].startswith("Class: ") else 4
        if len(body) < width:
            raise MalformedReviewError(
                "a finding needs a heading, Anchor:, Claim: and Resolution:", body[0][0]
            )
        (hn, head), (an, anchor), (cn, claim) = body[:3]
        klass = body[3][1][len("Class: ") :] if width == 5 else ""
        if width == 5 and not klass.strip():
            raise MalformedReviewError("`Class:` line with no class name", body[3][0])
        rn, resolution = body[width - 1]
        body = body[width:]
        m = FINDING_HEAD.match(head)
        if not m:
            raise MalformedReviewError(
                "finding heading %r is not `### <sha8>.<n> [sev] <file>:<line>`" % head[:80], hn
            )
        if m.group(1) != sha[:8]:
            raise MalformedReviewError(
                "finding id %s.%s does not belong to this commit" % (m.group(1), m.group(2)), hn
            )
        if not anchor.startswith("Anchor: ") or anchor[8:] not in ("in-diff", "outside-diff"):
            raise MalformedReviewError("expected `Anchor: in-diff|outside-diff`", an)
        if not claim.startswith("Claim: "):
            raise MalformedReviewError("expected `Claim: <text>`", cn)
        if not resolution.startswith("Resolution: "):
            raise MalformedReviewError("expected `Resolution: ...`", rn)
        finding = Finding(
            id="%s.%s" % (m.group(1), m.group(2)),
            severity=m.group(3),
            file=m.group(4),
            line=int(m.group(5)),
            anchor=anchor[8:],
            claim=claim[7:],
            resolution=resolution[12:],
            klass=klass,
        )
        if klass and klass not in _class_names():
            raise MalformedReviewError(
                "Class %r is not one of %s" % (klass[:40], ", ".join(_class_names())), hn
            )
        if not finding.resolution_kind():
            raise MalformedReviewError(
                "Resolution %r is not %s" % (finding.resolution[:80], RESOLUTION_GRAMMAR), rn
            )
        review.findings.append(finding)
    if body_sig(review.findings) != review.body_sig:
        raise MalformedReviewError(
            "Body-Sig %s does not match the findings (%s): a severity, file, line, anchor or claim was edited by hand"
            % (review.body_sig, body_sig(review.findings))
        )
    return review


def read_review(path):
    """(review, None) or (None, MalformedReviewError)."""
    try:
        return parse(pathlib.Path(path).read_text(encoding="utf-8")), None
    except OSError as exc:
        return None, MalformedReviewError("unreadable: %s" % exc)
    except MalformedReviewError as exc:
        return None, exc


def write_atomic(path, text):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix="." + path.name + ".")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)
    finally:
        with contextlib.suppress(OSError):
            os.unlink(tmp)


# --------------------------------------------------------------------------- the clean ledger (PLAN-clean-review-ledger D1-D3)


def ledger_eligible(review):
    """D1: True when the verdict leaves nothing to do, so it is a ledger line rather than a file. A finding has a resolution to mark, a failure has an attempt counter, a truncated diff was not seen whole and a dropped finding may deserve a human look: each of those stays `<sha40>.md`."""
    return (
        review.verdict in LEDGER_VERDICTS
        and not review.findings
        and not review.truncated
        and not review.unreviewed
        and review.dropped == 0
    )


def _ledger_cost(cost):
    """The cost as the `.md` record keeps it (4 decimals of USD, 1 of seconds), so a migrated line and its file agree."""
    if not cost:
        return None
    return {
        "calls": int(cost.get("calls") or 0),
        "seconds": round(float(cost.get("seconds") or 0.0), 1),
        "usd": round(float(cost.get("usd") or 0.0), 4),
    }


def _ledger_labels(labels):
    """The labels as `_labels_text` then `_parse_labels` would return them: an empty `why` reads back as `-`."""
    if not labels:
        return None
    return {
        "bump": labels.get("bump", "none"),
        "kind": list(labels.get("kind") or []),
        "why": normalise_claim(labels.get("why", ""), WHY_MAX) or "-",
    }


def ledger_doc(review):
    """The D2 object for one eligible review; ValueError for any other."""
    if not ledger_eligible(review):
        raise ValueError(
            "review %s is not ledger-eligible (verdict %r, %d finding(s), truncated %s, %d unreviewed, %d dropped)"
            % (
                review.sha8,
                review.verdict,
                len(review.findings),
                review.truncated,
                len(review.unreviewed),
                review.dropped,
            )
        )
    return {
        "attempt": int(review.attempt),
        "branch": review.branch,
        "cost": _ledger_cost(review.cost),
        "diff": {"bytes": int(review.diff_bytes), "files": int(review.diff_files)},
        "labels": _ledger_labels(review.labels),
        "model": review.model or "(none)",
        "parent": review.parent,
        "patch_id": review.patch_id,
        "repo": review.repo,
        "reviewed_at": review.reviewed_at,
        "sha": review.sha,
        "subject": normalise_claim(review.subject, 160) or "(no subject)",
        "v": LEDGER_V,
        "verdict": review.verdict,
    }


def ledger_line(review):
    """One ledger line, newline included: sorted keys, no spaces, UTF-8 kept."""
    return (
        json.dumps(ledger_doc(review), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        + "\n"
    )


def _is_int(value, low=0):
    return isinstance(value, int) and not isinstance(value, bool) and value >= low


def _is_num(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0


def _ledger_review(doc, n):
    """A `Review` from one parsed ledger object, or `MalformedReviewError(line=n)` carrying `.sha` when the line names one."""
    named = doc.get("sha") if isinstance(doc, dict) else None

    def bad(msg):
        err = MalformedReviewError("%s line %d: %s" % (LEDGER_NAME, n, msg), n)
        err.sha = named if isinstance(named, str) and SHA40.match(named) else ""
        return err

    if not isinstance(doc, dict):
        raise bad("not a JSON object")
    constant = sorted(k for k in doc if k in LEDGER_CONSTANT_KEYS)
    if constant:
        raise bad("carries %s, which only a `<sha40>.md` record may" % ", ".join(constant))
    unknown = sorted(set(doc) - LEDGER_KEYS)
    if unknown:
        raise bad("unknown key(s): %s" % ", ".join(unknown))
    missing = sorted(LEDGER_KEYS - set(doc))
    if missing:
        raise bad("missing key(s): %s" % ", ".join(missing))
    if doc["v"] != LEDGER_V or isinstance(doc["v"], bool):
        raise bad("v is %r, not %d" % (doc["v"], LEDGER_V))
    if not isinstance(doc["sha"], str) or not SHA40.match(doc["sha"]):
        raise bad("sha is not 40 hex characters")
    if doc["verdict"] not in LEDGER_VERDICTS:
        raise bad("verdict %r is not one of %s" % (doc["verdict"], ", ".join(LEDGER_VERDICTS)))
    if not isinstance(doc["parent"], str) or not (
        doc["parent"] == "(root)" or SHA40.match(doc["parent"])
    ):
        raise bad("parent is not a 40-hex sha or (root)")
    if not isinstance(doc["patch_id"], str) or not (
        doc["patch_id"] == "(none)" or SHA40.match(doc["patch_id"])
    ):
        raise bad("patch_id is not a 40-hex sha or (none)")
    if not _is_int(doc["attempt"], 1):
        raise bad("attempt is not an integer of at least 1")
    for key in ("subject", "model", "repo", "branch", "reviewed_at"):
        if not isinstance(doc[key], str):
            raise bad("%s is not a string" % key)
    diff = doc["diff"]
    if not (
        isinstance(diff, dict)
        and set(diff) == {"bytes", "files"}
        and _is_int(diff["bytes"])
        and _is_int(diff["files"])
    ):
        raise bad("diff is not {bytes, files} of non-negative integers")
    cost = doc["cost"]
    if cost is not None and not (
        isinstance(cost, dict)
        and set(cost) == {"calls", "seconds", "usd"}
        and _is_int(cost["calls"])
        and _is_num(cost["seconds"])
        and _is_num(cost["usd"])
    ):
        raise bad("cost is not null or {calls, seconds, usd}")
    labels = doc["labels"]
    if labels is not None and not (
        isinstance(labels, dict)
        and set(labels) == {"bump", "kind", "why"}
        and labels["bump"] in BUMPS
        and isinstance(labels["kind"], list)
        and all(k in KINDS for k in labels["kind"])
        and isinstance(labels["why"], str)
    ):
        raise bad("labels is not null or {bump, kind, why} with known values")
    return Review(
        sha=doc["sha"],
        subject=doc["subject"],
        repo=doc["repo"],
        branch=doc["branch"],
        parent=doc["parent"],
        patch_id=doc["patch_id"],
        reviewed_at=doc["reviewed_at"],
        model=doc["model"],
        cost=None if cost is None else dict(cost),
        diff_bytes=diff["bytes"],
        diff_files=diff["files"],
        verdict=doc["verdict"],
        attempt=doc["attempt"],
        labels=None if labels is None else dict(labels, kind=list(labels["kind"])),
        body_sig=body_sig([]),
    )


def parse_ledger(text):
    """(reviews, errors) from ledger text. Strict: a line that is not JSON, or whose object `_ledger_review` refuses, is an error naming its line. A sha seen twice keeps its first line (two checkouts on one branch can both append it, and either line is the same verdict)."""
    reviews, errors, seen = [], [], set()
    lines = text.split("\n")
    for n, line in enumerate(lines, start=1):
        if not line.strip():
            if n != len(lines):
                errors.append(
                    MalformedReviewError("%s line %d: an empty line" % (LEDGER_NAME, n), n)
                )
            continue
        try:
            doc = json.loads(line)
        except ValueError:
            err = MalformedReviewError("%s line %d: not JSON" % (LEDGER_NAME, n), n)
            err.sha = ""
            errors.append(err)
            continue
        try:
            review = _ledger_review(doc, n)
        except MalformedReviewError as exc:
            errors.append(exc)
            continue
        if review.sha in seen:
            continue
        seen.add(review.sha)
        reviews.append(review)
    return reviews, errors


def read_ledger(path):
    """(reviews, errors) for one ledger file; ([], []) when it does not exist. One parse per file state and process (`wl_core.file_memo`): a stop read the 4,539-line ledger 29 times. Each caller gets its own lists over shared records, which no reader changes (a ledger review has no finding to mark)."""
    import wl_core

    reviews, errors = wl_core.file_memo("review-ledger", path, lambda: _read_ledger(path))
    return list(reviews), list(errors)


def _read_ledger(path):
    """`read_ledger`, parsed from disk."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8")
    except FileNotFoundError:
        return [], []
    except (OSError, UnicodeDecodeError) as exc:
        err = MalformedReviewError("%s unreadable: %s" % (LEDGER_NAME, exc))
        err.sha = ""
        return [], [err]
    return parse_ledger(text)


def append_clean(root, branch, review, line=None):
    """D3: append the review's ledger line under an exclusive flock, once per sha. True when a line was written, False when the sha already had one.

    One `os.write` of the whole line on an `O_APPEND` descriptor, after re-reading the ledger under the lock, so two reviewer children (`max_concurrent`) and two sessions sharing the checkout neither tear a line nor write a sha twice. `line` overrides the codec, for the migration's round-trip test only.
    """
    import fcntl

    path = ledger_path(root, branch)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (line if line is not None else ledger_line(review)).encode("utf-8")
    fd = os.open(str(path), os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            existing, _errors = read_ledger(path)
            if any(r.sha == review.sha for r in existing):
                return False
            size = os.fstat(fd).st_size
            if size:
                with open(path, "rb") as fh:
                    fh.seek(size - 1)
                    if fh.read(1) != b"\n":
                        data = b"\n" + data
            os.write(fd, data)
            os.fsync(fd)
            return True
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


# THE PARSED REVIEW FILES (PR-TASK a43284ad). The 5,400 `<sha40>.md` records of a long branch are read by every stop and change only when one is marked; their parse is kept in the git common dir as `{name: [file_sig, fields]}`, one table per review directory. A record whose stat moved, one the table lacks and every malformed one is parsed again from its file. PARSE_V joins the table's key with the hash of this module's text, so a changed parser never reads an older parser's answer.
RECORDS_NAME = "rediacc-review-records-%s.json"


def _records_path(d):
    """The table of review directory `d`, or None outside a git checkout."""
    import wl_core

    dirs = wl_core._repo_git_dirs(d)
    if dirs is None or not wl_core.read_memo_on():
        return None
    return dirs[1] / (
        RECORDS_NAME % hashlib.sha1(os.path.realpath(d).encode("utf-8")).hexdigest()[:12]
    )


def _parser_id():
    """The hash of the parser's own text: this module and the class names it checks against."""
    text = pathlib.Path(__file__).read_bytes() + repr(sorted(_class_names())).encode("utf-8")
    return hashlib.sha1(text).hexdigest()[:16]


def _review_of(fields):
    """The `Review` a table row holds, or None when the row does not fit the dataclasses."""
    try:
        fields = dict(fields)
        fields["findings"] = [Finding(**f) for f in fields.get("findings") or []]
        return Review(**fields)
    except (TypeError, ValueError):
        return None


def _md_records(d):
    """[(path, review or None, error)] for every `*.md` of review directory `d`, in name order, through the parsed table."""
    import wl_core

    table_path = _records_path(d)
    parser = _parser_id() if table_path is not None else ""
    table: dict = {}
    moved = False
    if table_path is not None:
        with contextlib.suppress(OSError, ValueError):
            disk = json.loads(table_path.read_text(encoding="utf-8"))
            if isinstance(disk, dict) and disk.get("parser") == parser:
                got = disk.get("rows")
                table = got if isinstance(got, dict) else {}
    rows, out = {}, []
    for path in sorted(d.glob("*.md")):
        sig = wl_core.file_sig(path)
        row = table.get(path.name)
        if sig is not None and isinstance(row, list) and len(row) == 2 and row[0] == list(sig):
            review = _review_of(row[1])
            if review is not None:
                rows[path.name] = row
                out.append((path, review, None))
                continue
        moved = True
        review, err = read_review(path)
        out.append((path, review, err))
        if review is not None and sig is not None and wl_core.file_sig(path) == sig:
            rows[path.name] = [list(sig), dataclasses.asdict(review)]
    if table_path is not None and (moved or len(rows) != len(table)):
        with contextlib.suppress(OSError, TypeError, ValueError):
            write_atomic(
                table_path,
                json.dumps({"parser": parser, "rows": rows}, separators=(",", ":")),
            )
    return out


def dir_records(d):
    """([(path, review)], [(path, error)]) for one review directory: every `*.md`, then every ledger line whose sha has no `.md` (the stricter record wins). A ledger review's path is the ledger itself."""
    d = pathlib.Path(d)
    records: list[tuple[pathlib.Path, Review]] = []
    malformed: list[tuple[pathlib.Path, MalformedReviewError]] = []
    if not d.is_dir():
        return records, malformed
    md_shas = set()
    for path, review, err in _md_records(d):
        md_shas.add(path.stem)
        if review is None:
            malformed.append((path, err))
            continue
        md_shas.add(review.sha)
        records.append((path, review))
    lp = d / LEDGER_NAME
    reviews, errors = read_ledger(lp)
    malformed.extend((lp, err) for err in errors)
    records.extend((lp, r) for r in reviews if r.sha not in md_shas)
    return records, malformed


# --------------------------------------------------------------------------- locks and slots (section 3.2)


def _pid_is_reviewer(pid):
    try:
        pid = int(pid)
        if pid <= 0:
            return False  # kill(0, 0) signals our own group and would read as alive
        os.kill(pid, 0)
    except (TypeError, ValueError, ProcessLookupError, PermissionError, OSError):
        return False
    try:
        cmdline = pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except OSError:
        return True
    return b"wl_review" in cmdline


def lock_path(sha):
    return state_dir() / "locks" / ("%s.lock" % sha)


def lock_live(sha, now=None):
    """True while a reviewer holds this sha: its pid is a live wl_review, or a spawn is still inside its grace window."""
    try:
        doc = json.loads(lock_path(sha).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return False
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_review.lock_live", exc, sha[:8])
        return False
    if not isinstance(doc, dict):
        return False
    if _pid_is_reviewer(doc.get("pid")):
        return True
    if doc.get("pid") is None:
        return (now or time.time()) - float(doc.get("start") or 0) < SPAWN_GRACE_S
    return False


def acquire_lock(sha, branch, pid=None, now=None):
    """Take the per-sha lock; a stale one is replaced. False when a live reviewer holds it."""
    path = lock_path(sha)
    doc = {"pid": pid, "start": now or time.time(), "branch": branch}
    # One guard for every commit's lock: it is held for a moment, and one file per commit would pile up.
    guard = path.with_name("acquire.guard")
    return wl_common.take_lock(path, doc, lambda: lock_live(sha, now), guard) is None


def set_lock_pid(sha, pid):
    path = lock_path(sha)
    with contextlib.suppress(OSError, ValueError):
        doc = json.loads(path.read_text(encoding="utf-8"))
        doc["pid"] = pid
        write_atomic(path, json.dumps(doc))


def release_lock(sha):
    with contextlib.suppress(OSError):
        lock_path(sha).unlink()


def acquire_slot(cfg, sleep=time.sleep, clock=time.monotonic):
    """A model-call slot out of `max_concurrent`, waiting up to `slot_wait_s`. Returns its path, or None on timeout."""
    slots = state_dir() / "slots"
    deadline = clock() + float(cfg["slot_wait_s"])
    while True:
        for n in range(max(1, int(cfg["max_concurrent"]))):
            path = slots / ("%d.slot" % n)
            try:
                fd = os.open(str(path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
            except FileExistsError:
                try:
                    holder = int(path.read_text(encoding="utf-8").strip() or 0)
                except (OSError, ValueError):
                    holder = 0
                if not _pid_is_reviewer(holder):
                    with contextlib.suppress(OSError):
                        path.unlink()
                continue
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(str(os.getpid()))
            return path
        if clock() >= deadline:
            return None
        sleep(2)


# --------------------------------------------------------------------------- coverage (section 3.1)


_POLICY: list = []


def _policy():
    """This hook tree's own `commit_policy` (the landing-record reader), loaded once by file; None when it cannot be loaded. Read from the file's tree, not from a judged root: a fixture repository carries no `.claude/`."""
    if not _POLICY:
        try:
            _POLICY.append(_load_commit_policy(CONSOLE_ROOT))
        except Exception as exc:
            # Loud, not silent: without commit_policy `review_root` answers the main checkout and `base_range` walks the PR-branch commits again.
            sys.stderr.write(
                "wl_review: commit_policy could not be loaded (%s: %s); review verbs act on the main checkout\n"
                % (type(exc).__name__, str(exc)[:160])
            )
            _POLICY.append(None)
    return _POLICY[0]


def records_root(root):
    """The checkout whose `agent/` holds the records for `root`: the main checkout holding `root` when `root` is a lease tree (`wl_core.lease_main`), else `root` itself.

    A LEASE HOLDS NO RECORD (PR-TASK a43284ad, measured 2026-12-19). A lease at `<main>/.claude/worktrees/<id>` never commits `agent/**` (`block_lease_boundary`), so a record written there is stranded. A lease's own copy of this file has its CONSOLE_ROOT in the lease, and a `--run` typed there wrote 9cfa34e9's record and a 255-row security ledger (`wl_reviewsec`) into lease agent-a16795fe912a4c49c; `./run.sh worktree refresh` then refused the lease as dirty. Every entry that reads or writes records (review_root, `--run` and its `--root`, run_review, trigger, verb) passes its root through here. The commit under review is still read from the lease's object store, which the main checkout shares.
    """
    import wl_core

    tree = pathlib.Path(root)
    return wl_core.lease_main(tree) or tree


def review_root(project, cwd=None):
    """The tree whose review records a review verb typed in `cwd` (default: the process's cwd) acts on: the bound tree `cwd` lies in, else `project`.

    TWO TREES, TWO RECORD DIRECTORIES (worklist #edb41f10, measured 2026-11-21). The landing tree holds the PR branch and the main checkout the development branch, and each branch's records live in its own tree's `agent/reviews/<branch>/`. The worklist store resolves to the main checkout from either tree, and the review verbs once resolved there too: `--review-commit` typed in the landing tree committed the development branch's records in the main checkout and left the landing record uncommitted. With no landing record, or a `cwd` in neither bound tree, the answer is `project`, the reading before the binding existed. A `project` that is a lease tree (the lease's own copy of this file) is read as the main checkout holding it (`records_root`), and a `cwd` inside a lease lies inside that main checkout.
    """
    project = records_root(project)
    policy = _policy()
    try:
        where = cwd or os.getcwd()
    except OSError:
        return pathlib.Path(project)
    if policy is None:
        return pathlib.Path(project)
    try:
        return pathlib.Path(policy.command_tree(str(project), str(where)))
    except Exception:
        return pathlib.Path(project)


def landing_base(repo, branch, tip="HEAD"):
    """`merge-base(<landing branch>, <tip>)` for a branch stacked on the landing tree's PR branch, else "".

    A STACKED DEVELOPMENT BRANCH DOES NOT OWN ITS BASE'S COMMITS (worklist #688c7385, measured 2026-11-21). The development branch is cut from the PR branch, so `merge-base(origin/main, tip)..tip` walked every PR-branch commit too: after the stacked cut four commits reviewed on 1104-1 were reviewed again into agent/reviews/1121-1/. The landing record (`commit_policy.tree_binding`, a submodule reading its superproject's) names the PR branch; its local ref, else `origin/<branch>`, is the base. "" with no valid record, on the record's own branch, or when neither ref resolves.
    """
    policy = _policy()
    if policy is None or not branch:
        return ""
    try:
        record, _role = policy.tree_binding(str(repo))
    except Exception as exc:
        # Loud, like `_policy`: without the record the range walks the PR-branch commits again, which is the defect this function exists to prevent.
        sys.stderr.write(
            "wl_review: the landing record could not be read (%s: %s); the review base falls back to origin/main\n"
            % (type(exc).__name__, exc)
        )
        return ""
    if record is None or record["branch"] == branch:
        return ""
    for ref in ("refs/heads/%s" % record["branch"], "refs/remotes/origin/%s" % record["branch"]):
        if git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % ref):
            return git_out(repo, "merge-base", ref, tip)
    return ""


def base_range(repo, branch, tip="HEAD"):
    """The branch's own commits: `origin/main..<tip>` on main (a hotfix), else `merge-base(origin/main, <tip>)..<tip>`, or `landing_base..<tip>` when that is newer (a development branch stacked on the landing tree's PR branch). "" when origin/main is unknown. `tip` is HEAD unless the branch is judged at its pushed ref (check_state)."""
    if not git_out(repo, "rev-parse", "-q", "--verify", "origin/main^{commit}"):
        return ""
    if branch == "main":
        return "origin/main..%s" % tip
    base = git_out(repo, "merge-base", "origin/main", tip)
    if not base:
        return ""
    # The landing base counts only when it descends from main's: a stacked base that does not sit above main's merge-base (an old PR ref left below origin/main after the PR merged) is dropped, and the main base stands; one that descends from main's base is used.
    stacked = landing_base(repo, branch, tip)
    if (
        stacked
        and stacked != base
        and git(repo, "merge-base", "--is-ancestor", base, stacked)[0] == 0
    ):
        base = stacked
    return "%s..%s" % (base, tip)


def branch_commits(repo, rng, limit):
    """Newest first: [{sha, author_date, subject, paths}] for the non-merge commits of `rng`."""
    if not rng:
        return []
    rc, out = git(
        repo,
        "log",
        "--no-merges",
        "-n",
        str(limit),
        "--format=%x1e%H%x1f%aI%x1f%s",
        "--name-only",
        rng,
    )
    if rc != 0:
        return []
    commits = []
    for record in out.split("\x1e"):
        if not record.strip():
            continue
        head, _, rest = record.partition("\n")
        parts = head.split("\x1f")
        if len(parts) < 3:
            continue
        paths = [p for p in rest.split("\n") if p.strip()]
        commits.append(
            {"sha": parts[0], "author_date": parts[1], "subject": parts[2], "paths": paths}
        )
    return commits


def reviews_only(paths):
    return bool(paths) and all(p.startswith(REVIEWS_REL + "/") for p in paths)


def before_epoch(author_date, cfg):
    epoch = _parse_iso(cfg.get("review_epoch") or "")
    when = _parse_iso(author_date)
    return bool(epoch and when and when < epoch)


def review_index(root, branch):
    """{sha: path} and {patch_id: sha} for the branch directory's records: the `.md` files, read from headers only, then the ledger lines (a ledger review's path is the ledger). A garbled ledger line covers nothing here; `branch_state` reports it as malformed."""
    by_sha: dict[str, pathlib.Path] = {}
    by_patch: dict[str, str] = {}
    d = branch_dir(root, branch)
    if not d.is_dir():
        return by_sha, by_patch
    for path in sorted(d.glob("*.md")):
        sha = path.stem
        if not SHA40.match(sha):
            continue
        by_sha[sha] = path
        try:
            with path.open(encoding="utf-8") as fh:
                for _ in range(10):
                    line = fh.readline()
                    if line.startswith("Patch-Id: "):
                        pid = line[len("Patch-Id: ") :].strip()
                        if SHA40.match(pid):
                            by_patch.setdefault(pid, sha)
                        break
        except OSError:
            continue
    lp = d / LEDGER_NAME
    for review in read_ledger(lp)[0]:
        by_sha.setdefault(review.sha, lp)
        if SHA40.match(review.patch_id):
            by_patch.setdefault(review.patch_id, review.sha)
    return by_sha, by_patch


def patch_id(repo, sha):
    rc, diff = git(repo, "show", "--format=", "--no-color", sha)
    if rc != 0 or not diff.strip():
        return ""
    rc, out = git(repo, "patch-id", "--stable", stdin=diff)
    return out.split()[0] if rc == 0 and out.split() else ""


def prefetch_diff_blobs(repo, rev_range, *paths, shas=None):
    """Fetch the blobs `rev_range`'s diffs read in one request, in a partial clone. CI's pytest job clones with `filter: blob:none`, where `git log -p` fetches them one commit at a time: over 200 s against 16 s for this repo's 1779 commits (measured 2026-11-01). `--raw` names both sides of every change without reading a blob. Mode 160000 is a gitlink, which is a commit of another repository, and naming one fails the whole fetch. `paths` limits the listing to a pathspec, for a walk over one file's versions. Best-effort: on any failure the diffs still fetch lazily."""
    rc, promisor = git(repo, "config", "--get", "remote.origin.promisor")
    if rc != 0 or promisor.strip() != "true":
        return
    pathspec = ("--", *paths) if paths else ()
    # `shas` names the commits outright (the patch-id cache's misses), read through `--no-walk --stdin` in place of the range.
    walk = ("--no-walk", "--stdin") if shas else (rev_range,)
    rc, raw = git(
        repo,
        "log",
        "--raw",
        "--no-renames",
        "--no-abbrev",
        "--no-merges",
        "--format=",
        *walk,
        *pathspec,
        stdin=("\n".join(shas) + "\n") if shas else None,
    )
    if rc != 0:
        return
    oids = set()
    for line in raw.splitlines():
        fields = line.split()
        if len(fields) < 4:
            continue
        if fields[0] != ":160000":
            oids.add(fields[2])
        if fields[1] != "160000":
            oids.add(fields[3])
    wanted = sorted(oid for oid in oids if oid.strip("0"))
    if wanted:
        git(
            repo,
            "-c",
            "fetch.negotiationAlgorithm=noop",
            "fetch",
            "--quiet",
            "origin",
            "--no-tags",
            "--no-write-fetch-head",
            "--recurse-submodules=no",
            "--filter=blob:none",
            "--stdin",
            stdin="\n".join(wanted) + "\n",
            timeout=120,
        )


# THE PATCH-ID CACHE (#546d8312, measured 2026-12-20). A commit's patch-id never changes, yet every push guard run recomputed it for the whole branch: one `git log -p` piped to `git patch-id` over 6566 commits took 85 s of block_push_with_unrecorded_reviews' 90 s, past the dispatcher's budget, so the guard timed out and failed open on every push of the branch. The values now live in one file per repository under its git common dir, keyed by commit sha (with the log.showRoot setting in the name, since it changes a root commit's value), and only the misses are computed.
PATCH_ID_CACHE = "rediacc-patch-ids-%s.json"
# Past this many entries the file is cut back to the range just read, so a long-lived clone does not grow it without bound.
PATCH_ID_CACHE_MAX = 50000
# Misses are computed and saved this many at a time, newest first, so a caller cut off at its budget (the push guard gets 20 s, and a cold branch of 6566 commits took 85 s) still leaves the chunks it finished on disk, and the next caller starts from there (review finding 8e36fef3.1). About 6 s per chunk on this host.
PATCH_ID_CHUNK = 500


def _patch_id_cache_path(repo):
    common = git_out(repo, "rev-parse", "--git-common-dir")
    if not common:
        return None
    show_root = git_out(repo, "config", "--bool", "--get", "log.showRoot") or "unset"
    return pathlib.Path(repo, common) / (PATCH_ID_CACHE % show_root)


def _patch_id_cache_load(path):
    if path is None:
        return {}
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError):
        return {}
    return (
        {k: v for k, v in data.items() if SHA40.match(k) and isinstance(v, str)}
        if isinstance(data, dict)
        else {}
    )


def _patch_id_cache_save(path, cache, keep):
    """Atomic replace; a failed write only costs the next run a recompute."""
    if path is None:
        return
    if len(cache) > PATCH_ID_CACHE_MAX:
        cache = {k: cache[k] for k in keep if k in cache}
    try:
        fd, tmp = tempfile.mkstemp(prefix=path.name + ".", dir=str(path.parent))
        with os.fdopen(fd, "w") as fh:
            json.dump(cache, fh, separators=(",", ":"))
        os.replace(tmp, path)
    except OSError:
        with contextlib.suppress(OSError, UnboundLocalError):
            os.unlink(tmp)


def _computed_patch_ids(repo, rev_range, shas):
    """`{sha: patch-id}` for `shas` (every non-merge commit of `rev_range` when `shas` is None), from one `git log -p` piped to one `git patch-id --stable`; None when either git call fails."""
    prefetch_diff_blobs(repo, rev_range, shas=shas)
    walk = ("--no-walk", "--stdin") if shas else (rev_range,)
    rc, log = git(
        repo,
        "log",
        "-p",
        "--no-merges",
        "--no-color",
        "--format=commit %H",
        *walk,
        stdin=("\n".join(shas) + "\n") if shas else None,
        timeout=120,
    )
    if rc != 0:
        return None
    if not log.strip():
        return {}
    rc, out = git(repo, "patch-id", "--stable", stdin=log, timeout=120)
    if rc != 0:
        return None
    pairs = (line.split() for line in out.splitlines())
    return {row[1]: row[0] for row in pairs if len(row) == 2}


def patch_ids(repo, rev_range, only=None):
    """`{sha: patch-id}` for every non-merge commit of `rev_range`, or for just the commits in `only` when it is given (a list, taken as it is, so `rev_range` is not listed): the same value `patch_id` gives each commit, read from the patch-id cache, with only the commits the cache lacks computed in chunks of PATCH_ID_CHUNK, each saved as it finishes (1759 commits took 19 s one by one and 5 s batched; 9459 cached commits read in 0.08 s, measured 2026-12-20).

    An empty commit has no diff and no entry, as `patch_id` returns "" for it; the cache records it as "" so it is not recomputed. No `--root`: `git show` honours `log.showRoot` for a root commit, and so does `git log`, so the two agree under either setting. None when a git call fails, so a caller can fall back to `patch_id` per commit rather than read the whole range as unmapped."""
    if only is None:
        rc, listed = git(repo, "rev-list", "--no-merges", rev_range, timeout=120)
        if rc != 0:
            return None
        shas = listed.split()
    else:
        shas = list(only)
    if not shas:
        return {}
    path = _patch_id_cache_path(repo)
    cache = _patch_id_cache_load(path)
    missing = [s for s in shas if s not in cache]
    for start in range(0, len(missing), PATCH_ID_CHUNK):
        chunk = missing[start : start + PATCH_ID_CHUNK]
        fresh = _computed_patch_ids(repo, rev_range, chunk)
        if fresh is None:
            return None
        for sha in chunk:
            cache[sha] = fresh.get(sha, "")
        _patch_id_cache_save(path, cache, shas)
    return {s: cache[s] for s in shas if cache.get(s)}


def uncovered(root, repo, branch, cfg=None, tip="HEAD", index=None):
    """Commits of the branch, newest first, that have no review record (a `.md` file or a ledger line, by sha or patch-id) and no live reviewer.

    Dropped before the question is asked: merge commits, commits that touch only `agent/reviews/` (no review of reviews), empty commits and commits authored before `review_epoch`.
    `index` is `review_index(root, branch)` when the caller already read it for another repository of the same branch. The patch-ids come from the range's cache (`patch_ids`), read when the first commit without a record asks; a range git cannot answer falls back to one commit at a time.
    """
    cfg = cfg or load_config(root)
    rng = base_range(repo, branch, tip)
    commits = branch_commits(repo, rng, int(cfg["max_uncovered_scan"]))
    by_sha, by_patch = index if index is not None else review_index(root, branch)
    ranged = None
    out = []
    for c in commits:
        if not c["paths"] or reviews_only(c["paths"]) or before_epoch(c["author_date"], cfg):
            continue
        if c["sha"] in by_sha or lock_live(c["sha"]):
            continue
        if by_patch:
            if ranged is None:
                ranged = patch_ids(repo, rng)
                if ranged is None:
                    ranged = {k["sha"]: patch_id(repo, k["sha"]) for k in commits}
            if ranged.get(c["sha"], "") in by_patch:
                continue
        out.append(c["sha"])
    return out


def in_scope_shas(root, repo, branch, cfg=None, tip="HEAD"):
    """Every commit of the branch the review applies to (the same filter as `uncovered`, without the coverage test)."""
    cfg = cfg or load_config(root)
    commits = branch_commits(repo, base_range(repo, branch, tip), int(cfg["max_uncovered_scan"]))
    return [
        c["sha"]
        for c in commits
        if c["paths"] and not reviews_only(c["paths"]) and not before_epoch(c["author_date"], cfg)
    ]


def spawn_detached(root, repo, sha, branch, python=None):
    """Take the sha's lock and start the reviewer DETACHED. Returns the child's pid, or 0 when a live reviewer already holds the sha.

    H3 of the plan: the post-bash runner captures each member's pipes, so a child that inherited them would hold the Bash call open for the whole review. DEVNULL in, a log file out, its own session, every other descriptor closed.
    """
    if not acquire_lock(sha, branch):
        return 0
    log = state_dir() / "logs" / ("%s.log" % sha)
    argv = [
        python or sys.executable,
        str(SELF),
        "--run",
        sha,
        "--branch",
        branch,
        "--repo",
        repo_label(root, repo),
        "--root",
        str(root),
        "--lock-held",
    ]
    try:
        with open(log, "ab") as fh:
            proc = subprocess.Popen(
                argv,
                cwd=str(root),
                stdin=subprocess.DEVNULL,
                stdout=fh,
                stderr=subprocess.STDOUT,
                start_new_session=True,
                close_fds=True,
                # Nothing the reviewer or the CLI it starts runs may refresh the index under the lead's own call.
                env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"},
            )
    except OSError:
        release_lock(sha)
        raise
    set_lock_pid(sha, proc.pid)
    return proc.pid


def operation_pending(root, repo):
    """(tree, operation) for the first of `repo` and `root` with a halted rebase, merge, cherry-pick, revert or am (wl_git.operation_in_progress), else None."""
    import wl_git

    for tree in dict.fromkeys(str(t) for t in (repo, root)):
        name = wl_git.operation_in_progress(tree)
        if name:
            return tree, name
    return None


def trigger(root, repo, cfg=None, spawn=spawn_detached):
    """Start reviewers for up to `max_spawn_per_trigger` uncovered commits of the repo's branch. Returns [(sha, pid)].

    NOTHING STARTS while a history operation is halted in `repo` or in `root`, the tree the records land in (`operation_pending`, worklist #b07162cf): a reviewer appends to agent/reviews/<branch>/clean.jsonl or writes `<sha>.md`, and one unstaged tracked record makes `git rebase --continue` refuse. The replayed commits are reviewed once the operation ends, by the next trigger and by the backlog, which ask `uncovered` afresh. A lease `root` is its main checkout (`records_root`).
    """
    root = records_root(root)
    if operation_pending(root, repo):
        return []
    cfg = cfg or load_config(root)
    branch = current_branch(repo)
    if not branch:
        return []
    started = []
    for sha in uncovered(root, repo, branch, cfg)[: int(cfg["max_spawn_per_trigger"])]:
        pid = spawn(root, repo, sha, branch)
        if pid:
            started.append((sha, pid))
    return started


# --------------------------------------------------------------------------- the runner (sections 3.2 and 3.3)


def _commit_facts(repo, sha):
    """(paths, gitlink_only, subject, message, parent) for one commit, from the object store."""
    rc, raw = git(repo, "show", "--format=", "--raw", "--no-abbrev", "-M", sha)
    paths, modes = [], []
    if rc == 0:
        for line in raw.splitlines():
            if not line.startswith(":"):
                continue
            meta, _, names = line.partition("\t")
            fields = meta[1:].split()
            modes.append((fields[0], fields[1]) if len(fields) >= 2 else ("", ""))
            paths.append(names.split("\t")[-1])
    gitlink_only = bool(modes) and all("160000" in pair for pair in modes)
    message = git_out(repo, "show", "-s", "--format=%B", sha)
    subject = message.split("\n", 1)[0] if message else ""
    parent = git_out(repo, "rev-parse", "-q", "--verify", "%s^" % sha) or "(root)"
    return paths, gitlink_only, subject, message, parent


def _glob_re(glob):
    """Regex for a glob that uses only `**` (any depth) and `*` (no slash), the dialect `.ci/policy/record-paths.json` is written in."""
    out, i = [], 0
    while i < len(glob):
        if glob.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif glob.startswith("**", i):
            out.append(".*")
            i += 2
        elif glob[i] == "*":
            out.append("[^/]*")
            i += 1
        else:
            out.append(re.escape(glob[i]))
            i += 1
    return re.compile("".join(out) + r"\Z")


# A skip glob is honoured only when every path it can match is a record file: the skip list lives in files a commit can edit, so a glob such as "**", "agent/**" or "agent/**/*.py" would otherwise turn later code commits record-only (reviews 623c29ce.1 and c8abe868.1). The rule is positive, not a denylist: under agent/ the glob's last segment must name a record file (a *.jsonl or *.json pattern, or exactly STATE.md or QUEUE.md) and, for the pattern form, sit in a directory the glob names literally (agent/worklist/*.jsonl, never agent/**/*.json, which would take every JSON file under agent/); under .ci/config/ only the named record files are admitted, as literals.
SKIP_AGENT_ROOT = "agent/"
SKIP_AGENT_TAILS = (".jsonl", ".json")
SKIP_AGENT_NAMES = ("STATE.md", "QUEUE.md")
SKIP_CONFIG_LITERALS = (".ci/config/plan-boxes.json", ".ci/config/carried-reds.json")
#: The one value of a record's `review` key in .ci/policy/record-paths.json (check:ci-record-paths refuses any other): the record stays in the per-commit review.
REVIEW_KEEP = "keep"


def admissible_skip_glob(glob):
    """True when every path `glob` can match is a record file (see SKIP_AGENT_* and SKIP_CONFIG_LITERALS)."""
    # The review records themselves: skip_globs adds this glob whatever the lists hold, so the policy naming it is no widening. Refusing it printed a refusal on every run for the one glob that was then skipped anyway (found 2026-11-16 by running skip_globs on the real policy).
    if glob in SKIP_CONFIG_LITERALS or glob == REVIEWS_REL + "/**":
        return True
    if not glob.startswith(SKIP_AGENT_ROOT):
        return False
    head, _, tail = glob.rpartition("/")
    if tail in SKIP_AGENT_NAMES:
        return True
    # The directory of a pattern glob is named literally below agent/ (one wildcard segment at
    # most would still span every directory's JSON), so a json pattern cannot reach another tree.
    literal_dir = head != SKIP_AGENT_ROOT.rstrip("/") and not any(c in head for c in "*?[")
    return literal_dir and tail.endswith(SKIP_AGENT_TAILS)


def skip_globs(root, cfg=None):
    """The reviewer's own skip list (PLAN-experience-feedback P5): `review_skip_globs` of commit-review.json plus every glob of `.ci/policy/record-paths.json`, read at runtime and never edited here. A path matching one is a record (a ledger, a worklist, a review file, or a STATE.md the config list names), not code, so it leaves the reviewed diff and the stat. The record file's `except` globs are honoured. A glob that could match a non-record file is refused (admissible_skip_glob) and named on stderr, so the list cannot be widened to hide code.

    A RECORD MARKED `"review": "keep"` IS NOT A SKIP. The plan files and agent/INDEX.md advance a pre-push receipt like any record (operator ruling 2026-11-16) and are still reviewed per commit, so the policy marks them and they are left out here in silence: they were never asked to be skipped, so there is nothing to refuse and nothing to print. The flag can only add to what is reviewed. A commit that deletes it leaves a glob admissible_skip_glob refuses, which is named on stderr and reviewed anyway.
    """
    cfg = cfg if cfg is not None else load_config(root)
    globs: list[tuple[str, list[str]]] = [
        (g, []) for g in cfg.get("review_skip_globs") or [] if isinstance(g, str)
    ]
    try:
        importlib.import_module("wl_proc")  # its import puts .ci on sys.path
        from rediacc_ci.policy_paths import policy_path

        doc = json.loads(policy_path("record-paths.json", root).read_text(encoding="utf-8"))
        for rec in doc.get("records", []):
            if isinstance(rec, dict) and isinstance(rec.get("glob"), str):
                if rec.get("review") == REVIEW_KEEP:
                    continue
                excepts = [e for e in rec.get("except") or [] if isinstance(e, str)]
                globs.append((rec["glob"], excepts))
    except ImportError as exc:
        print(
            "wl_review: record-paths globs not loaded, so record files may enter the reviewed diff (%s)"
            % exc,
            file=sys.stderr,
        )
    except (OSError, ValueError, AttributeError):
        pass
    refused = [g for g, _e in globs if not admissible_skip_glob(g)]
    if refused:
        print(
            "wl_review: skip glob(s) refused (outside the record roots or covering code): %s"
            % ", ".join(refused),
            file=sys.stderr,
        )
    globs = [(g, ex) for g, ex in globs if admissible_skip_glob(g)]
    if not any(g == REVIEWS_REL + "/**" for g, _e in globs):
        globs.append((REVIEWS_REL + "/**", []))
    return [(_glob_re(g), [_glob_re(e) for e in ex], g) for g, ex in globs]


def numstat_rows(repo, sha):
    """[(path, added, deleted)] for every path of `sha`, read verbatim from `git show --numstat -z` (a binary file counts as "-"); None when git failed, so a failed read is not an empty stat."""
    rc, out = git(repo, "show", "--numstat", "-z", "--format=", sha)
    if rc != 0:
        return None
    rows = []
    fields = out.split("\0")
    k = 0
    while k < len(fields):
        head = fields[k].lstrip("\n")
        k += 1
        if not head:
            continue
        parts = head.split("\t", 2)
        if len(parts) < 3:
            continue
        added, deleted, path = parts[0], parts[1], parts[2]
        if path == "" and k + 1 < len(fields):
            # A rename: the record is "a\td\t" then the old and the new path as two fields.
            path = fields[k + 1]
            k += 2
        rows.append((path, added, deleted))
    return rows


def render_stat(rows, kept):
    """One `path | +added -deleted` line per row whose path is in `kept`, then a total line; "" when none is kept."""
    keep = set(kept)
    lines = ["%s | +%s -%s" % (p, a, d) for p, a, d in rows if p in keep]
    if not lines:
        return ""
    return "\n".join([*lines, "%d file(s) changed" % len(lines)])


def stat_paths(paths, skips):
    """The commit's paths the reviewed stat lists: every path the skip list does not cover, `except` globs honoured."""
    return [p for p in paths if not is_skipped_path(p, skips)]


def is_skipped_path(path, skips):
    return any(rx.match(path) and not any(e.match(path) for e in exc) for rx, exc, _g in skips)


def _is_skipped_chunk(chunk, skips):
    """True for a `diff --git` section of a file the skip list covers (review records included)."""
    m = re.match(r"diff --git a/(.*?) b/(.*)", chunk)
    return m is not None and is_skipped_path(m.group(2), skips)


def capped_diff(repo, sha, cap, skips=None):
    """(diff_text, total_bytes, file_count, unreviewed_files). Whole per-file sections are kept until `cap`; the rest are listed, never cut mid-file."""
    rc, diff = git(repo, "show", "-U%d" % ANCHOR_SLACK, "--no-color", "--format=", "-M", sha)
    if rc != 0:
        return "", 0, 0, []
    chunks = re.split(r"(?m)^(?=diff --git )", diff)
    # The review records that ride a commit (CLAUDE.md rule 1, Cadence) are the reviewer's own output, never its input: a commit of only those is not reviewed at all, and in a mixed commit they are left out, or every record would draw a finding about itself.
    skips = skips if skips is not None else skip_globs(CONSOLE_ROOT)
    chunks = [c for c in chunks if c.strip() and not _is_skipped_chunk(c, skips)]
    kept, cut, used = [], [], 0
    for chunk in chunks:
        m = re.match(r"diff --git a/(.*?) b/(.*)", chunk)
        name = m.group(2) if m else "?"
        size = len(chunk.encode("utf-8"))
        if used + size <= cap:
            kept.append(chunk)
            used += size
        elif not kept:
            # One file larger than the whole cap: send its head rather than nothing, and say so.
            kept.append(chunk.encode("utf-8")[:cap].decode("utf-8", "ignore"))
            used = cap
            cut.append(name + " (partial)")
        else:
            cut.append(name)
    return "".join(kept), len(diff.encode("utf-8")), len(chunks), cut


def hunk_ranges(diff_text):
    """{path: [(start, end)]} of new-side hunks."""
    ranges: dict[str, list[tuple[int, int]]] = {}
    current = None
    for line in diff_text.splitlines():
        if line.startswith("+++ "):
            target = line[4:]
            current = target[2:] if target.startswith("b/") else None
            continue
        m = re.match(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@", line)
        if m and current:
            start = int(m.group(1))
            length = int(m.group(2)) if m.group(2) is not None else 1
            ranges.setdefault(current, []).append((start, start + max(length, 1) - 1))
    return ranges


def validate(structured, paths, diff_text, sha, is_writing=None):
    """(verdict, findings, labels, dropped) from the model's object. A finding whose file is not in the commit is DROPPED and counted; one whose line is outside +-ANCHOR_SLACK of a new-side hunk keeps its severity and is marked outside-diff.

    WRITING IS NEVER ABOVE LOW. `is_writing(path)` is the commit policy's own `no_review_eligible` (agent/**, docs/**, **/*.md, minus .claude/** and CLAUDE.md), so the one definition of "purely writing" decides it. Measured on this feature's first live hour (2026-10-02): haiku rated a session STATE.md heading stamp and a generated agent/INDEX.md footer count `[high]`, and each would have refused the branch's push. A finding about prose stays on the record, as advisory.
    """
    ranges = hunk_ranges(diff_text)
    findings: list[Finding] = []
    dropped = 0
    raw = structured.get("findings") if isinstance(structured, dict) else None
    for item in (raw or [])[:MAX_FINDINGS]:
        if not isinstance(item, dict):
            dropped += 1
            continue
        path = str(item.get("file") or "").strip()
        if path not in paths and path[:2] in ("a/", "b/") and path[2:] in paths:
            path = path[2:]
        sev = item.get("severity")
        try:
            line = int(item.get("line") or 0)
        except (TypeError, ValueError):
            line = 0
        claim = normalise_claim(item.get("claim"))
        klass = item.get("class")
        if (
            path not in paths
            or sev not in SEV_RANK
            or line < 1
            or not claim
            or klass not in FINDING_CLASSES
        ):
            dropped += 1
            continue
        if is_writing is not None and sev != "low" and is_writing(path):
            sev = "low"
        inside = any(
            lo - ANCHOR_SLACK <= line <= hi + ANCHOR_SLACK for lo, hi in ranges.get(path, ())
        )
        findings.append(
            Finding(
                id="%s.%d" % (sha[:8], len(findings) + 1),
                severity=sev,
                file=path,
                line=line,
                anchor="in-diff" if inside else "outside-diff",
                claim=claim,
                klass=klass,
            )
        )
    labels_in = structured.get("labels") if isinstance(structured, dict) else None
    labels = None
    if isinstance(labels_in, dict) and labels_in.get("bump") in BUMPS:
        kinds = [k for k in (labels_in.get("kind") or []) if k in KINDS]
        labels = {
            "bump": labels_in["bump"],
            "kind": sorted(set(kinds), key=KINDS.index),
            "why": normalise_claim(labels_in.get("why", ""), WHY_MAX),
        }
    return ("findings" if findings else "clean"), findings, labels, dropped


# --------------------------------------------------------------------------- the existence oracle
#
# WHY. The model sees hunks, not files: `capped_diff` keeps ANCHOR_SLACK lines of context and drops whole files past `diff_cap_bytes`, and the call has no tools. A definition or an import outside that window is invisible, and the model turns the absence into a claim ("GH_REPO is undefined", "functools is not imported, NameError"). On 2026-10-07 four of those were recorded [high]/[medium] on 30117014 and
# each blocked a stop until hand-refuted, and every Python or TypeScript "undefined/not imported" claim in the branch history (11 of them, 0930-1 to 1007-1) was resolved not-a-bug. The tree at the commit answers the question for nothing, so it is asked there before the claim is recorded.
#
# WHAT IT DOES. A finding whose claim asserts a name is undefined, missing, not imported or not shown (EXISTENCE_CLAIM) on a Python or JS/TS file has every code-shaped identifier pulled out of its claim, and each one is looked up in the commit's tree: a Python name by LEGB over the post-image's AST at the finding's line (module scope, the enclosing functions, builtins), `mod.attr` through the
# module's own file in the tree (or the stdlib's own object), `obj.attr` as a declaration (`__slots__`, `self.x =`, a class member, an argparse dest) in the file or a repo module it imports; a JS/TS name by declaration or import anywhere in the file. When EVERY identifier is found, the claim is refuted and the finding is closed `not-a-bug | refuted by the existence oracle: <ident> <how> at <path:line> ... | oracle <isoZ>`. It stays in the record, claim intact, and
# `surface_new` names it, so the audit trail is the record itself.
#
# WHICH WAY IT FAILS. Anything it cannot resolve (no identifier in the claim, a syntax error, an identifier it cannot find, a third-party module, a module with `__getattr__`, a prose file) leaves the finding open exactly as the model wrote it. A refutation needs a positive hit for every name, so a genuinely undefined name, which has no hit, is recorded as before. The JS/TS lookup ignores scope (a
# `const x` in another function counts); `tsc` in CI is the backstop that catches what that over-counts, and a Python NameError is decided by scope, not by a grep.

PY_SUFFIXES = (".py",)
JS_SUFFIXES = (".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs")
# A STRONG phrase is an existence claim on its own.
EXISTENCE_STRONG = re.compile(
    r"\b(?:not\s+(?:been\s+)?(?:defined|declared|imported)|never\s+(?:defined|declared|imported)"
    r"|missing\s+(?:an?\s+)?import|no\s+such\s+(?:function|attribute|method|name|module|variable|symbol|class)"
    r"|has\s+no\s+attribute|undefined\s+(?:function|variable|name|symbol|identifier|reference|import|constant|attribute|method)"
    r"|NameError|ReferenceError|ImportError|ModuleNotFoundError)\b",
    re.IGNORECASE,
)
# A WEAK phrase ("does not appear", "not shown in the diff", "typo") is as often about a string, a behaviour or a hidden implementation ("not shown in diff; this may raise a different exception type"), so it counts only beside the error a missing name produces. AttributeError alone is a TYPE claim as often as a name claim ("rel is a Path, .startswith() raises AttributeError"), hence the pairing.
EXISTENCE_WEAK = re.compile(
    r"\b(?:(?:does\s+not|doesn't|do\s+not|don't)\s+(?:exist|appear)|not\s+(?:shown|visible)|typo|misspel\w*)\b",
    re.IGNORECASE,
)
EXISTENCE_ERROR = re.compile(r"\b(?:AttributeError|NameError|ReferenceError|ImportError)\b")
# `undefined` alone is a VALUE in JS/TS ("returns undefined when the key is absent") and a name claim only in Python, which has no such value.
EXISTENCE_PY_UNDEFINED = re.compile(r"\bundefined\b", re.IGNORECASE)
_SPAN = re.compile(r"`([^`\n]+)`")
_SPAN_STRINGS = re.compile(r"\"(?:[^\"\\\n]|\\.)*\"|'(?:[^'\\\n]|\\.)*'")
_DOTTED = re.compile(r"(?<![\w./\-$])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)(?![\w/\-])")
_CALL = re.compile(r"(?<![\w./\-$])([A-Za-z_$][\w$]*)\(")
_SNAKE = re.compile(r"(?<![\w./\-$])([A-Za-z0-9]*_[\w]*|_[\w]+)(?![\w./(\-])")
_CAMEL = re.compile(r"(?<![\w./\-$])([a-z][a-z0-9]*[A-Z][\w]*)(?![\w./(\-])")
_SPAN_NAME = re.compile(r"(?<![\w.$\-])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)")
# Nouns a claim puts between a name and its verb ("the _git function is not defined"); the subject is then the word before the noun. `name` and `helper` are not here: both are ordinary identifiers.
_SUBJECT_NOUNS = frozenset(
    (
        "function",
        "module",
        "variable",
        "method",
        "attribute",
        "constant",
        "class",
        "symbol",
        "import",
    )
)
_SUBJECT_VERB = re.compile(
    r"\s+(?:is|are|was|were)\s+(?:not\s+(?:defined|declared|imported)|undefined|never\s+(?:defined|declared|imported))\b",
    re.IGNORECASE,
)
_SUBJECT_AFTER = re.compile(
    r"\bundefined\s+(?:function|variable|name|method|attribute|constant|class|symbol|import)\s+`?([A-Za-z_][\w.]*)",
    re.IGNORECASE,
)
_WORD = re.compile(r"[A-Za-z_][\w.]*")
_KEYWORDS = frozenset(
    [
        *keyword.kwlist,
        *keyword.softkwlist,
        *(
            "const",
            "let",
            "var",
            "function",
            "return",
            "new",
            "typeof",
            "instanceof",
            "await",
            "async",
            "of",
        ),
        *(
            "null",
            "undefined",
            "true",
            "false",
            "this",
            "void",
            "delete",
            "switch",
            "case",
            "default",
            "throw",
        ),
        *(
            "catch",
            "extends",
            "static",
            "type",
            "interface",
            "enum",
            "export",
            "do",
            "super",
            "self",
            "cls",
        ),
    ]
)
_FILE_EXT = frozenset(
    (
        "py",
        "ts",
        "tsx",
        "mts",
        "cts",
        "js",
        "jsx",
        "mjs",
        "cjs",
        "md",
        "json",
        "jsonl",
        "yml",
        "yaml",
        "toml",
        "sh",
        "bash",
        "txt",
        "lock",
        "cfg",
        "ini",
        "html",
        "css",
        "go",
        "rs",
        "com",
        "org",
        "io",
        "sql",
    )
)
_NOT_NAMES = frozenset(("e.g", "i.e", "etc", "vs", "self", "cls", "this"))
_JS_GLOBALS = frozenset(
    (
        "console",
        "process",
        "JSON",
        "Math",
        "Object",
        "Array",
        "String",
        "Number",
        "Boolean",
        "Promise",
        "Map",
        "Set",
        "WeakMap",
        "Symbol",
        "Date",
        "RegExp",
        "Error",
        "Buffer",
        "globalThis",
        "undefined",
        "null",
        "require",
        "module",
        "exports",
        "__dirname",
        "__filename",
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "URL",
        "fetch",
    )
)


def existence_claim(claim, path=""):
    """True when the claim asserts a name is undefined, missing or not imported (see EXISTENCE_STRONG and EXISTENCE_WEAK)."""
    if EXISTENCE_STRONG.search(claim):
        return True
    if EXISTENCE_WEAK.search(claim) and EXISTENCE_ERROR.search(claim):
        return True
    return bool(path.endswith(PY_SUFFIXES) and EXISTENCE_PY_UNDEFINED.search(claim))


def claimed_identifiers(claim):
    """The code-shaped identifiers a claim names, in order, deduplicated: `a.b` chains, `name(` calls, snake_case and camelCase words, and backtick spans that are one identifier. String literals inside a backtick span are code and are blanked; quotes in prose are only delimiters and are kept, so a quoted name is still checked. File names, exception class names and `e.g` are not identifiers."""
    spans = [_SPAN_STRINGS.sub(" ", s) for s in _SPAN.findall(claim)]
    prose = _SPAN.sub(" ", claim)
    out: list[str] = []

    def add(tok, called=False):
        tok = tok.strip(".")
        if not tok or tok in _NOT_NAMES or tok in out:
            return
        last = tok.rsplit(".", 1)[-1]
        if "." in tok and last.lower() in _FILE_EXT and not called:
            return
        if re.search(r"(?:Error|Exception|Warning)$", last) or tok.isdigit():
            return
        if "." in tok and any(seg in ("", "e", "i") for seg in tok.split(".")):
            return
        out.append(tok)

    for text in [prose, *spans]:
        dotted: set[int] = set()
        for m in _DOTTED.finditer(text):
            add(m.group(1), called=text[m.end(1) : m.end(1) + 1] == "(")
            dotted.update(range(m.start(1), m.end(1)))
        for rx in (_CALL, _SNAKE, _CAMEL):
            for m in rx.finditer(text):
                if m.start(1) not in dotted:
                    add(m.group(1))
    for s in spans:
        # Every name in a code span is cited code: `x = f()` names x as well as f, and a subject left out could let the other names refute a claim that is about it.
        for m in _SPAN_NAME.finditer(s):
            if m.group(1) not in _KEYWORDS:
                add(m.group(1), called=s[m.end(1) : m.end(1) + 1] == "(")
    # The grammatical subject of the existence phrase, even a plain word ("x is undefined", "the _git function is not defined"). It is added unfiltered: a pronoun ("it is undefined") resolves to nothing, so the claim stays open rather than being refuted by the other names it mentions.
    subjects = [m.group(1) for m in _SUBJECT_AFTER.finditer(prose)]
    plain = claim.replace("`", "")
    for m in _SUBJECT_VERB.finditer(plain):
        subject = _subject_before(plain, m.start())
        if subject:
            subjects.append(subject)
    for raw in subjects:
        tok = raw.strip(".")
        if tok and tok not in out:
            out.append(tok)
    return out


_CONJUNCTIONS = frozenset(("but", "and", "or", "yet", "so", "then"))
_RELATIVES = frozenset(("which", "that", "who"))
_ARTICLES = frozenset(("the", "a", "an", "this", "its", "their"))


def _subject_before(text, end):
    """The word a `... is not defined` phrase at `end` is about: the word before it, past a generic noun ("the _git function"); for a relative ("x, which is undefined") the word the relative refers to; for an elided subject ("contextlib is used ... but is not imported") the first word of the clause. "" when there is no word; a pronoun is returned as is, and it resolves to nothing."""
    words = _WORD.findall(text[:end])

    def drop_noun(ws):
        if len(ws) > 1 and ws[-1].lower() in _SUBJECT_NOUNS:
            ws.pop()
        return ws

    words = drop_noun(words)
    if not words:
        return ""
    if words[-1].lower() in _RELATIVES and len(words) > 1:
        return drop_noun(words[:-1])[-1]
    if words[-1].lower() in _CONJUNCTIONS:
        start = max(text.rfind("; ", 0, end), text.rfind(". ", 0, end)) + 1
        clause = _WORD.findall(text[start:end])
        while clause and clause[0].lower() in _ARTICLES:
            clause.pop(0)
        if clause:
            return clause[0]
    return words[-1]


def _quoted_line(text, claim):
    """The one line of `text` that a backtick span of the claim quotes (whitespace-insensitive, at least 6 characters), or 0. A quote the model copied is a better scope anchor than the line number it reported."""
    lines = [re.sub(r"\s+", "", ln) for ln in text.split("\n")]
    for span in _SPAN.findall(claim):
        norm = re.sub(r"\s+", "", span)
        if len(norm) < 6:
            continue
        hits = [n for n, ln in enumerate(lines, start=1) if norm in ln]
        if len(hits) == 1:
            return hits[0]
    return 0


class _Tree:
    """Read-only access to one commit's tree, cached: the file list and blob text."""

    def __init__(self, repo, sha):
        self.repo, self.sha = repo, sha
        self._files: list[str] | None = None
        self._blobs: dict[str, str | None] = {}
        self._asts: dict[str, object] = {}

    def files(self):
        if self._files is None:
            rc, out = git(self.repo, "ls-tree", "-r", "--name-only", self.sha, timeout=60)
            self._files = out.splitlines() if rc == 0 else []
        return self._files

    def text(self, path):
        if path not in self._blobs:
            rc, out = git(self.repo, "show", "%s:%s" % (self.sha, path))
            self._blobs[path] = out if rc == 0 else None
        return self._blobs[path]

    def ast(self, path):
        import ast

        if path not in self._asts:
            src = self.text(path)
            try:
                self._asts[path] = ast.parse(src, filename=path) if src is not None else None
            except (SyntaxError, ValueError):
                self._asts[path] = None
        return self._asts[path]

    def module_file(self, dotted, near, level=0):
        """The tracked `.py` file a Python module path names, or "". A relative import (`level` dots) resolves from `near`'s directory; an absolute one by suffix, preferring the match that shares the longest directory prefix with `near`."""
        rel = dotted.replace(".", "/") if dotted else ""
        if level:
            base = pathlib.PurePosixPath(near).parent
            for _ in range(level - 1):
                base = base.parent
            stem = (base / rel).as_posix() if rel else base.as_posix()
            for cand in (stem + ".py", stem + "/__init__.py"):
                if cand in set(self.files()):
                    return cand
            return ""
        if not rel:
            return ""
        hits = [
            f
            for f in self.files()
            for tail in (rel + ".py", rel + "/__init__.py")
            if f == tail or f.endswith("/" + tail)
        ]
        if not hits:
            return ""

        def shared(f):
            # Whole path components, so `a/bc` and `a/bd` share one directory, not the characters `a/b`.
            mine, theirs = os.path.dirname(f).split("/"), os.path.dirname(near).split("/")
            n = 0
            while n < min(len(mine), len(theirs)) and mine[n] == theirs[n]:
                n += 1
            return n

        return max(hits, key=lambda f: (shared(f), -len(f)))


def _py_bindings(nodes, fn=None):
    """{name: line} bound directly in one scope: the statements in `nodes` (plus `fn`'s parameters), not descending into nested functions, classes or lambdas, whose own names ARE bindings here. Imports bind their alias or their first segment."""
    import ast

    bound: dict[str, int] = {}

    def put(name, line):
        bound.setdefault(name, line)

    if fn is not None:
        a = fn.args
        for arg in [*a.posonlyargs, *a.args, *a.kwonlyargs, a.vararg, a.kwarg]:
            if arg is not None:
                put(arg.arg, arg.lineno)
    stack = list(nodes)
    while stack:
        node = stack.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            put(node.name, node.lineno)
            stack.extend(node.decorator_list)
            continue
        if isinstance(
            node, (ast.Lambda, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
        ):
            # Their own scopes: a comprehension's target is not bound in the function around it.
            continue
        if isinstance(node, ast.If) and _type_checking_test(node.test):
            # `if TYPE_CHECKING:` imports exist for the type checker only; at runtime the name is unbound.
            stack.extend(node.orelse)
            continue
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            put(node.id, node.lineno)
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            for alias in node.names:
                if alias.name != "*":
                    put(alias.asname or alias.name.split(".")[0], node.lineno)
        elif isinstance(node, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) and node.name:
            put(node.name, node.lineno)
        stack.extend(ast.iter_child_nodes(node))
    return bound


def _type_checking_test(test):
    import ast

    return (isinstance(test, ast.Name) and test.id == "TYPE_CHECKING") or (
        isinstance(test, ast.Attribute) and test.attr == "TYPE_CHECKING"
    )


def _py_scopes(tree, line):
    """The scopes a name used at `line` resolves through, innermost first: (bindings, node) for each enclosing function (and a class body the line sits in directly), then the module."""
    import ast

    chain = []

    def walk(body, in_class=None):
        for node in body:
            end = getattr(node, "end_lineno", None) or getattr(node, "lineno", 0)
            if not (getattr(node, "lineno", 0) <= line <= end):
                continue
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                chain.append(_py_bindings(node.body, fn=node))
                walk(node.body)
                return
            if isinstance(node, ast.ClassDef):
                inner_len = len(chain)
                walk(node.body, in_class=node)
                if len(chain) == inner_len:
                    chain.append(_py_bindings(node.body))
                return
            for field in ("body", "orelse", "finalbody", "handlers", "cases"):
                sub = getattr(node, field, None)
                if isinstance(sub, list):
                    walk(sub, in_class)

    walk(tree.body)
    chain.reverse()
    chain.append(_py_bindings(tree.body))
    return chain


def _py_import_of(tree, name):
    """How `name` is bound by an import anywhere in the file: ("module", dotted, level) for `import a.b as name` / `from p import name` (which may be a submodule), else None."""
    import ast

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if (alias.asname or alias.name.split(".")[0]) == name:
                    return (alias.name if alias.asname else alias.name.split(".")[0], 0, "")
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if (alias.asname or alias.name) == name:
                    return (node.module or "", node.level, alias.name)
    return None


def _py_attr_declared(tree, attr):
    """The line where `attr` is declared as an attribute anywhere in `tree`: a class member (def, assignment, annotation), a `__slots__` string, `<expr>.attr = ...`, or an argparse `add_argument("--attr")` / `dest="attr"`. 0 when none."""
    import ast

    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef):
            for item in node.body:
                if (
                    isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
                    and item.name == attr
                ):
                    return item.lineno
                targets = (
                    item.targets
                    if isinstance(item, ast.Assign)
                    else [item.target]
                    if isinstance(item, ast.AnnAssign)
                    else []
                )
                for t in targets:
                    if isinstance(t, ast.Name) and t.id == attr:
                        return item.lineno
                    if isinstance(t, ast.Name) and t.id == "__slots__":
                        for c in ast.walk(item):
                            if isinstance(c, ast.Constant) and c.value == attr:
                                return c.lineno
        elif (
            isinstance(node, ast.Attribute)
            and node.attr == attr
            and isinstance(node.ctx, ast.Store)
        ):
            return node.lineno
        elif (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "add_argument"
        ):
            for c in [*node.args, *(k.value for k in node.keywords if k.arg == "dest")]:
                if (
                    isinstance(c, ast.Constant)
                    and isinstance(c.value, str)
                    and c.value.lstrip("-").replace("-", "_") == attr
                ):
                    return node.lineno
    return 0


def _py_module_attr(tree_obj, modfile, attr):
    """The line of a module-level binding of `attr` in `modfile`, -1 when the module defines `__getattr__` (anything goes, so nothing is proven), 0 when absent. A submodule `modfile`'s package also exposes `attr` when `<pkg>/<attr>.py` is tracked."""
    tree = tree_obj.ast(modfile)
    if tree is None:
        return 0
    top = _py_bindings(tree.body)
    if "__getattr__" in top:
        return -1
    if attr in top:
        return top[attr]
    if modfile.endswith("/__init__.py"):
        pkg = modfile[: -len("__init__.py")]
        if pkg + attr + ".py" in set(tree_obj.files()) or pkg + attr + "/__init__.py" in set(
            tree_obj.files()
        ):
            return 1
    return 0


# Stdlib modules whose import DOES something (opens a browser, prints, starts a GUI): never imported to answer a claim.
_STDLIB_ACTS_ON_IMPORT = frozenset(
    (
        "antigravity",
        "this",
        "turtle",
        "turtledemo",
        "tkinter",
        "idlelib",
        "__main__",
        "__hello__",
        "__phello__",
    )
)


def _stdlib_has(dotted, attrs):
    """True when stdlib module `dotted` has the attribute chain `attrs`. Imports only a module in `sys.stdlib_module_names`, never a third-party one."""
    import importlib

    top = dotted.split(".")[0]
    if top not in getattr(sys, "stdlib_module_names", ()) or top in _STDLIB_ACTS_ON_IMPORT:
        return False
    try:
        obj = importlib.import_module(dotted)
    # swallowed-failure-ok: False only withholds a refutation, so the finding the existence oracle was checking stays open for a human, which is the conservative answer to a module that will not import.
    except Exception:
        return False
    for a in attrs:
        if not hasattr(obj, a):
            return False
        obj = getattr(obj, a)
    return True


def _py_verify(tree_obj, path, line, ident):
    """Evidence text when `ident` provably exists for code at `path:line`, else ""."""
    import builtins

    tree = tree_obj.ast(path)
    if tree is None:
        return ""
    head, *attrs = ident.split(".")
    where = ""
    for scope in _py_scopes(tree, line):
        if head in scope:
            where = "%s:%d" % (path, scope[head])
            break
    if not where:
        if head in vars(builtins):
            if not attrs:
                return "%s is a builtin" % ident
            return (
                "%s is a builtin attribute" % ident
                if _stdlib_has("builtins", [head, *attrs])
                else ""
            )
        return ""
    if not attrs:
        return "%s bound at %s" % (ident, where)
    imp = _py_import_of(tree, head)
    if imp is not None:
        mod, level, name = imp
        full = ".".join(p for p in (mod, name) if p)
        modfile = tree_obj.module_file(full, path, level) if full or level else ""
        if not modfile and name:
            # `from p import name` where name is a symbol of p, not a submodule: its attributes are declarations in p.
            pfile = tree_obj.module_file(mod, path, level)
            ptree = tree_obj.ast(pfile) if pfile else None
            got = _py_attr_declared(ptree, attrs[0]) if ptree is not None else 0
            if got:
                return "%s declared at %s:%d (%s via %s)" % (ident, pfile, got, head, where)
            return ""
        if modfile:
            got = _py_module_attr(tree_obj, modfile, attrs[0])
            if got > 0:
                rest = attrs[1:]
                if rest:
                    mtree = tree_obj.ast(modfile)
                    if mtree is None or not all(_py_attr_declared(mtree, a) for a in rest):
                        return ""
                return "%s defined at %s:%d (%s imported at %s)" % (
                    ident,
                    modfile,
                    got,
                    head,
                    where,
                )
            return ""
        if not level and _stdlib_has(full or head, attrs):
            return "%s exists in the stdlib (%s imported at %s)" % (ident, full or head, where)
        return ""
    # Not a module: an object's attribute, declared in this file or in a repo module it imports.
    places = [path]
    import ast

    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            for alias in node.names:
                mod = (
                    alias.name
                    if isinstance(node, ast.Import)
                    else ".".join(p for p in (node.module or "", alias.name) if p)
                )
                lvl = 0 if isinstance(node, ast.Import) else node.level
                f = tree_obj.module_file(mod, path, lvl) or (
                    tree_obj.module_file(node.module or "", path, lvl)
                    if isinstance(node, ast.ImportFrom)
                    else ""
                )
                if f and f not in places:
                    places.append(f)
    found = []
    for a in attrs:
        hit = ""
        for f in places:
            t = tree_obj.ast(f)
            got = _py_attr_declared(t, a) if t is not None else 0
            if got:
                hit = "%s:%d" % (f, got)
                break
        if not hit:
            return ""
        found.append(hit)
    return "%s declared at %s (%s bound at %s)" % (ident, ", ".join(found), head, where)


def _js_decl_line(text, name):
    """The 1-based line of a declaration or import of `name` anywhere in a JS/TS file, 0 when none. Scope-blind on purpose (see the section header)."""
    n = re.escape(name)
    pats = (
        r"\b(?:function\*?|class|const|let|var|enum|interface|type|namespace)\s+%s\b" % n,
        r"\bimport\s+%s\b" % n,
        r"\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{[^}]*\b%s\b[^}]*\}" % n,
        r"\*\s+as\s+%s\b" % n,
        r"\b(?:const|let|var)\s*[{\[][^=;]*\b%s\b[^=;]*[}\]]\s*=" % n,
    )
    for p in pats:
        m = re.search(p, text, re.DOTALL)
        if m:
            return text.count("\n", 0, m.start()) + 1
    return 0


def _js_verify(tree_obj, path, ident):
    text = tree_obj.text(path)
    if text is None:
        return ""
    head, *attrs = ident.split(".")
    if head in _JS_GLOBALS and not attrs:
        return "%s is a JS global" % ident
    got = _js_decl_line(text, head)
    if not got:
        return ""
    if not attrs:
        return "%s declared at %s:%d" % (ident, path, got)
    m = re.search(
        r"\bimport\s+(?:\*\s+as\s+%s|%s)\s+from\s+['\"](\.[^'\"]+)['\"]"
        % (re.escape(head), re.escape(head)),
        text,
    )
    if not m:
        return ""
    base = (pathlib.PurePosixPath(path).parent / m.group(1)).as_posix()
    base = os.path.normpath(base)
    files = set(tree_obj.files())
    stem = re.sub(r"\.(?:js|mjs|cjs)$", "", base)
    for cand in [
        base,
        *(stem + s for s in JS_SUFFIXES),
        *(stem + "/index" + s for s in JS_SUFFIXES),
    ]:
        if cand in files:
            mtext = tree_obj.text(cand) or ""
            a = re.escape(attrs[0])
            hit = re.search(
                r"\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|enum|interface|type|namespace)\s+%s\b|\bexport\s*\{[^}]*\b%s\b[^}]*\}"
                % (a, a),
                mtext,
            )
            if hit:
                return "%s exported at %s:%d" % (ident, cand, mtext.count("\n", 0, hit.start()) + 1)
            return ""
    return ""


def refute_existence(tree_obj, finding):
    """Evidence (one line, "|"-free) that every identifier the finding's existence claim names exists at the commit, or "" when the claim is not an existence claim, names no identifier, or any one identifier cannot be found."""
    path = finding.file
    if not existence_claim(finding.claim, path):
        return ""
    if path.endswith(PY_SUFFIXES):
        line = _quoted_line(tree_obj.text(path) or "", finding.claim) or finding.line

        def lookup(ident):
            return _py_verify(tree_obj, path, line, ident)

    elif path.endswith(JS_SUFFIXES):

        def lookup(ident):
            return _js_verify(tree_obj, path, ident)

    else:
        return ""
    idents = claimed_identifiers(finding.claim)
    if not idents:
        return ""
    proofs = []
    for ident in idents:
        try:
            proof = lookup(ident)
        # swallowed-failure-ok: "" refutes nothing, so the finding stays open for a human; a lookup that fails on one identifier must not close a finding the oracle could not prove wrong.
        except Exception:
            return ""
        if not proof:
            return ""
        proofs.append(proof)
    return normalise_claim(
        "refuted by the existence oracle at %s: %s" % (tree_obj.sha[:12], "; ".join(proofs)), 400
    ).replace("|", "/")


def apply_existence_oracle(repo, sha, findings, now=None, log=print):
    """Close every finding `refute_existence` refutes, in place, as `not-a-bug | <evidence> | oracle <isoZ>`. Returns the ids closed."""
    if not findings:
        return []
    tree_obj = _Tree(repo, sha)
    closed = []
    for f in findings:
        if f.resolution != "open":
            continue
        evidence = refute_existence(tree_obj, f)
        if evidence:
            f.resolution = "not-a-bug | %s | %s %s" % (evidence, ORACLE_SIGNER, now_iso(now))
            closed.append(f.id)
            log("%s refuted: %s" % (f.id, evidence))
    return closed


def resolve_claude():
    return shutil.which("claude") or os.path.expanduser("~/.local/bin/claude")


def claude_reviewer(prompt, cfg, log=print):
    """(structured_output, why, cost) from one tool-less, schema-constrained haiku call. One retry when the answer carries no structured output. `cost` sums every call made ({"usd", "calls", "seconds"}), or is None when the CLI reported no cost; run_review writes it as the record's `Cost:` line."""
    import wl_proc

    workdir = (
        pathlib.Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
        / "claude-worklist"
        / ".review"
    )
    workdir.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    env["STOPHOOK_CHILD"] = "1"
    env["COMMIT_REVIEW_CHILD"] = "1"
    env["GIT_OPTIONAL_LOCKS"] = "0"
    argv = [
        resolve_claude(),
        "-p",
        "--output-format",
        "json",
        "--json-schema",
        json.dumps(SCHEMA),
        "--model",
        str(cfg["model"]),
        "--tools",
        "",
        "--max-budget-usd",
        str(cfg["budget_usd"]),
    ]
    import wl_judge

    def _call():
        # The prompt goes on stdin: on argv a large one fails with E2BIG ("[Errno 7] Argument list too long").
        return wl_proc.run(
            argv, input_text=prompt, timeout=int(cfg["timeout_s"]), env=env, cwd=str(workdir)
        )

    why = ""
    spent = {"usd": 0.0, "calls": 0, "seconds": 0.0, "known": False}

    def _cost():
        if not spent["calls"] or not spent["known"]:
            return None
        return {"usd": spent["usd"], "calls": spent["calls"], "seconds": round(spent["seconds"], 1)}

    for attempt in (1, 2):
        started = time.time()
        proc = _call()
        if proc.timed_out:
            spent["calls"] += 1
            spent["seconds"] += time.time() - started
            return None, "model call timed out after %ss" % cfg["timeout_s"], _cost()
        if proc.returncode not in (0, wl_proc.SPAWN_FAILED_RC):
            # A schema exhaustion (exit 1, `error_max_structured_output_retries`) is one sample failing, retried once by the shared helper every schema-constrained call site routes through (check:ci-schema-call-sites); any other non-zero exit is reported with the helper's explanation of it, as at the other sites.
            proc, retry_why = wl_judge.retry_schema_exhaustion("commit review", proc, _call)
            if proc is None:
                return None, normalise_claim(retry_why, 300), _cost()
        took = time.time() - started
        try:
            envelope = json.loads(proc.stdout or "")
        except ValueError:
            envelope = None
        cost = envelope.get("total_cost_usd") if isinstance(envelope, dict) else None
        log("call %d: rc=%s %.1fs cost=%s" % (attempt, proc.returncode, took, cost))
        spent["calls"] += 1
        spent["seconds"] += took
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            spent["usd"] += float(cost)
            spent["known"] = True
        if isinstance(envelope, dict) and isinstance(envelope.get("structured_output"), dict):
            return envelope["structured_output"], "", _cost()
        if isinstance(envelope, dict):
            why = "no structured output (rc=%s, subtype=%s)" % (
                proc.returncode,
                envelope.get("subtype"),
            )
        else:
            why = "model call failed (rc=%s): %s" % (
                proc.returncode,
                normalise_claim((proc.stderr or proc.stdout or "")[-300:], 160) or "no output",
            )
        if proc.returncode == wl_proc.SPAWN_FAILED_RC:
            break
    return None, why, _cost()


PRIOR_MAX_FILES = 8


def prior_lines(idx, paths, limit=PRIOR_MAX_FILES):
    """One "Prior on this file" line per touched file that has history in the A1 index, the files with the most fixed findings first, at most `limit`. A file with no fixed or refuted finding adds nothing."""
    import wl_reviewclass

    rows = []
    for path in sorted(set(paths)):
        prior = wl_reviewclass.file_prior(idx, path)
        if prior["fixed"] or prior["refuted"]:
            rows.append((-prior["fixed"], path, prior))
    rows.sort(key=lambda r: (r[0], r[1]))
    return [
        "Prior on this file: %s: %d fixed, %d refuted%s."
        % (path, p["fixed"], p["refuted"], (", top class %s" % p["top"]) if p["top"] else "")
        for _n, path, p in rows[:limit]
    ]


def prior_text(root, paths, log=print):
    """The prompt's prior block ("" when no touched file has history, or the index cannot be read: a prior is never a reason to fail a review)."""
    import wl_reviewclass

    notes: list[str] = []
    try:
        lines = prior_lines(wl_reviewclass.index(root, notes=notes), paths)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        log("prior-on-file index unavailable (%s: %s)" % (type(exc).__name__, exc))
        return ""
    for note in notes:
        log(note)
    return "\n".join(lines) + "\n\n" if lines else ""


def security_text(root, paths, log=print):
    """The prompt's security checklist block (wl_reviewsec.render): the base items of .claude/config/review-security.json plus the learned lines about these paths, under the checklist's character cap; "" with a logged reason when the checklist cannot be read."""
    import wl_reviewsec

    return wl_reviewsec.security_text(root, paths, log)


def _load_commit_policy(root):
    """`.claude/rediacc_hooks/commit_policy.py` loaded BY FILE, as the git-level hooks load it: it is stdlib-only, and no sys.path entry is added."""
    path = pathlib.Path(root) / ".claude" / "rediacc_hooks" / "commit_policy.py"
    spec = importlib.util.spec_from_file_location("commit_policy_for_review", path)
    if spec is None or spec.loader is None:
        return None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _writing_test(root):
    """`path -> bool`: is this one path purely writing under the commit policy? None when the policy cannot be read (then no finding is capped)."""
    try:
        policy = _load_commit_policy(root)
        cfg = policy.load_config(str(root)) if policy is not None else None
    # swallowed-failure-ok: None caps no finding, so every finding keeps its full severity, the conservative answer when commit_policy itself cannot be loaded (the handler is for `_load_commit_policy`, which can raise on a missing or broken file; `load_config` falls back to defaults and never raises).
    except Exception:
        return None
    if policy is None:
        return None
    return lambda path: bool(policy.no_review_eligible([path], cfg)[0])


def _no_review_skip(root, message, paths):
    """True when the subject carries `[no-review]` and every path is eligible under the commit policy, re-checked here as the commit-policy plan's section 4.2 requires. A `[hotfix]` is always reviewed."""
    try:
        policy = _load_commit_policy(root)
    except (OSError, ImportError, SyntaxError):
        return False
    if policy is None:
        return False
    tags = policy.tags(message or "")
    if "no-review" not in tags or "hotfix" in tags:
        return False
    # load_config falls back to the defaults on an unreadable config and never raises, so nothing is caught here.
    cfg = policy.load_config(str(root))
    eligible, _offenders = policy.no_review_eligible(paths, cfg)
    return bool(eligible)


def run_review(
    root,
    repo_label_text,
    sha,
    branch,
    cfg=None,
    reviewer=None,
    lock_held=False,
    now=None,
    log=print,
):
    """Review one commit and record it: a ledger line for a `ledger_eligible` verdict, a `<sha40>.md` file for any other. Returns the path written (the ledger, or the file), or None when nothing was owed (a live reviewer, a rebased copy, a reviews-only commit). A lease `root` records in its main checkout (`records_root`)."""
    root = records_root(root)
    cfg = cfg or load_config(root)
    repo = repo_from_label(root, repo_label_text)
    full = git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % sha)
    if not full:
        log("unknown commit %s in %s" % (sha, repo))
        return None
    if not lock_held and not acquire_lock(full, branch, pid=os.getpid()):
        log("a live reviewer already holds %s" % full)
        return None
    if lock_held:
        set_lock_pid(full, os.getpid())
    slot = None
    try:
        paths, gitlink_only, subject, message, parent = _commit_facts(repo, full)
        if not paths or reviews_only(paths):
            log("nothing to review in %s" % full)
            return None
        skips = skip_globs(root, cfg)
        out_path = review_path(root, branch, full)
        pid = patch_id(repo, full)
        _by_sha, by_patch = review_index(root, branch)
        twin = by_patch.get(pid) if pid else None
        if twin is not None and twin != full:
            log("rebased copy of %s (patch-id %s); nothing written" % (twin, pid))
            return None
        previous, _err = read_review(out_path) if out_path.exists() else (None, None)
        review = Review(
            sha=full,
            subject=subject,
            repo=repo_label(root, repo),
            branch=branch,
            parent=parent,
            patch_id=pid or "(none)",
            model=str(cfg["model"]),
            attempt=(previous.attempt + 1)
            if previous is not None and not previous.finished()
            else 1,
        )
        if gitlink_only:
            review.verdict, review.model = "skipped (gitlink-only)", "(none)"
        elif _no_review_skip(root, message, paths):
            review.verdict, review.model = "skipped (no-review)", "(none)"
        elif all(is_skipped_path(p, skips) for p in paths):
            review.verdict, review.model = "skipped (record-only)", "(none)"
        else:
            diff_text, total, nfiles, cut = capped_diff(
                repo, full, int(cfg["diff_cap_bytes"]), skips
            )
            review.diff_bytes, review.diff_files = total, nfiles
            review.truncated, review.unreviewed = bool(cut), cut
            # The stat lists exactly the paths the diff kept, through the same is_skipped_path
            # test (its `except` globs included), so the two never disagree (review 623c29ce.2).
            kept = stat_paths(paths, skips)
            # The stat is built from the commit's own --numstat -z (every path verbatim, no pathspec): no argv limit on a large commit and no glob magic in a path such as `a[1].py` (review 60c6a9aa.1 and .2).
            rows = numstat_rows(repo, full)
            if rows is None:
                log("numstat failed for %s: the stat is withheld" % full[:12])
                stat = "(unavailable: git show --numstat failed)"
            else:
                stat = render_stat(rows, kept)
            prompt = PROMPT % {
                # The security checklist rides the `prior` slot ahead of the prior lines, so the template keeps the placeholders every caller fills.
                "prior": security_text(root, kept, log) + prior_text(root, kept, log),
                "message": message or "(empty)",
                "stat": stat or "(empty)",
                "truncated": ", ".join(cut) or "(none)",
                "diff": diff_text or "(empty)",
            }
            slot = acquire_slot(cfg)
            if slot is None:
                review.verdict = "failed (queue timeout)"
            else:
                # A reviewer returns (structured, why) or, as claude_reviewer does, (structured, why, cost).
                answer = (reviewer or claude_reviewer)(prompt, cfg, log)
                structured, why = answer[0], answer[1]
                review.cost = answer[2] if len(answer) > 2 else None
                if structured is None:
                    review.verdict = "failed (%s)" % normalise_claim(why, 180).replace(
                        "(", "["
                    ).replace(")", "]")
                else:
                    review.verdict, review.findings, review.labels, review.dropped = validate(
                        structured, paths, diff_text, full, is_writing=_writing_test(root)
                    )
                    apply_existence_oracle(repo, full, review.findings, now=now, log=log)
        review.reviewed_at = now_iso(now)
        # A REVIEWER STARTED BEFORE A REBASE BEGAN still finishes during it (worklist #b07162cf), so the write asks again: a record written now is an unstaged tracked change `git rebase --continue` refuses over. The verdict is dropped, the commit stays uncovered, and the next trigger or the backlog reviews it after the operation ends.
        pending = operation_pending(root, repo)
        if pending:
            log(
                "not recorded: a %s is in progress in %s; %s stays uncovered and is reviewed after it ends"
                % (pending[1], pending[0], full[:12])
            )
            return None
        # D3: a `.md` beats a ledger line. A verdict with nothing to do becomes a ledger line, unless a finished `.md` already stands for the sha (a findings record is never unlinked by a later clean result: the new verdict overwrites it, as any re-review does). A failed `.md` is replaced: the line goes in first, then the file goes.
        if ledger_eligible(review) and (previous is None or not previous.finished()):
            lp = ledger_path(root, branch)
            wrote = append_clean(root, branch, review)
            if out_path.exists():
                out_path.unlink()
            log("%s %s: %s" % ("appended to" if wrote else "already in", lp, review.verdict))
            return lp
        write_atomic(out_path, render(review))
        log("wrote %s: %s, %d finding(s)" % (out_path, review.verdict, len(review.findings)))
        return out_path
    finally:
        if slot is not None:
            with contextlib.suppress(OSError):
                slot.unlink()
        release_lock(full)


# --------------------------------------------------------------------------- what every reader asks (section 7)


def _untracked_or_modified(root, d):
    rc, out = git(root, "status", "--porcelain", "--untracked-files=all", "--", str(d))
    if rc != 0:
        return set()
    names = set()
    for line in out.splitlines():
        name = line[3:].strip().strip('"')
        names.add(pathlib.Path(root, name).resolve())
    return names


def branch_state(root, branch, cfg=None, items=None, repos=None, extra_repos=(), tip="HEAD"):
    """Everything a reader needs about the branch's reviews, computed once.

    A legacy `deferred #<item>` lands in `st["deferred"]` at any severity, whatever state its item is in (agent/plans/PLAN-deferred-findings-block-merge.md D1), and push_refusals refuses it. `items`, when given, is the worklist fold as {item_id: state} or {item_id: (state, text, ...)}: a deferral whose own item, or any item whose text names the finding, is leased `[>]` is also listed in `st["deferred_in_flight"]`, which moves its Stop-hook line from the block to the note (D5) and changes no refusal.
    `repos`, when given, limits the coverage walk; default: the console plus every repo a review in the directory names.
    `extra_repos` is added to whichever set that is: `--status` and `--check` add branch_repos() so a submodule review still in flight (no file yet) is walked, without dropping a repo only a review file names.
    """
    cfg = cfg or load_config(root)
    block_rank = SEV_RANK[cfg["block_at"]]
    d = branch_dir(root, branch)
    st = {
        "branch": branch,
        "dir": d,
        "reviews": [],
        "malformed": [],
        "blocking": [],
        "absent": [],
        "advisory": [],
        "failed": [],
        "failed_stuck": [],
        "in_flight": [],
        "uncommitted": [],
        "uncovered": [],
        "deferred": [],
        "deferred_in_flight": [],
        "blocking_in_flight": [],
    }
    leased = _leased_items(items)
    dirty = _untracked_or_modified(root, d) if d.is_dir() else set()
    seen_repos = {"console"}
    records, st["malformed"] = dir_records(d)
    lp = d / LEDGER_NAME
    if lp.resolve() in dirty:
        st["uncommitted"].append(lp)
    # A tracked `.md` that is gone from disk (a failed record a clean retry replaced with a ledger line) is a change to record too.
    for gone in sorted(dirty):
        if gone.suffix == ".md" and gone.parent == d.resolve() and not gone.exists():
            st["uncommitted"].append(d / gone.name)
    for path, review in records:
        st["reviews"].append((path, review))
        seen_repos.add(review.repo)
        if path.suffix == ".md" and path.resolve() in dirty:
            st["uncommitted"].append(path)
        if not review.finished():
            (st["failed_stuck"] if review.attempt >= FAIL_OPEN_AFTER else st["failed"]).append(
                (path, review)
            )
        for f in review.findings:
            kind = f.resolution_kind()
            if kind == "deferred":
                st["deferred"].append((path, f))
                if f.deferred_item() in leased or any(f.id in text for text in leased.values()):
                    st["deferred_in_flight"].append((path, f))
                continue
            if kind != "open":
                continue
            blocks = finding_blocks(f, block_rank)
            if blocks and _work_absent(root, review, tip):
                # The same reading `--review-mark` refuses with: the reviewed work is on the branch neither as itself nor as a copy, so there is nothing to fix and the finding is not listed as open.
                st["absent"].append((path, f))
                continue
            (st["blocking"] if blocks else st["advisory"]).append((path, f))
            if blocks and any(f.id in text for text in leased.values()):
                st["blocking_in_flight"].append((path, f))
    index = None
    labels = set(repos if repos is not None else seen_repos) | set(extra_repos)
    for label, repo in one_label_per_repo(root, labels):
        if not (repo / ".git").exists():
            continue
        if current_branch(repo) != branch and label != "console":
            continue
        walk_tip = tip if label == "console" else "HEAD"
        for sha in in_scope_shas(root, repo, branch, cfg, walk_tip):
            if lock_live(sha):
                st["in_flight"].append((label, sha))
        # One index for every repository of the walk: it reads the branch's review directory, which no repository changes.
        index = review_index(root, branch) if index is None else index
        for sha in uncovered(root, repo, branch, cfg, walk_tip, index):
            st["uncovered"].append((label, sha))
    return st


def _work_absent(root, review, tip="HEAD"):
    """True when `branch_copies` finds the reviewed commit on the branch neither as itself nor as a copy (a cherry-pick line, a patch-id or a re-cut twin). False when it cannot tell: another branch's repo, a missing repo or a git failure leave the finding listed."""
    try:
        repo = repo_from_label(root, review.repo)
        if not (repo / ".git").exists():
            return False
        return not branch_copies(
            repo, review.sha, review.patch_id, tip if review.repo == "console" else "HEAD"
        )
    except (ValueError, OSError):
        return False


def _leased_items(items):
    """{item_id: text} of every `[>]` item in a worklist fold given as {id: state} or {id: (state, text, ...)}; text is "" when the fold carries none."""
    out = {}
    for item_id, rec in (items or {}).items():
        state, text = (
            (rec, "") if isinstance(rec, str) else (rec[0], rec[1] if len(rec) > 1 else "")
        )
        if state == ">":
            out[item_id] = text or ""
    return out


def branch_repos(root, branch):
    """Every repository the push guard could judge for this branch: the console, plus each `.gitmodules` checkout that is on a branch of the same name.

    `--status` and `--check` read this, so what they print is what `block_push_with_unrecorded_reviews` refuses on. A submodule commit whose reviewer is still running has no review file yet, so walking only the repositories a review names (branch_state's default) printed "clean" while the push of private/renet was refused IN FLIGHT.
    """
    labels = ["console"]
    rc, out = git(root, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    if rc != 0:
        return labels
    for line in out.splitlines():
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        label = parts[1].strip()
        repo = pathlib.Path(root) / label
        if (repo / ".git").exists() and current_branch(repo) == branch:
            labels.append(label)
    return labels


def run_command(label, sha, branch):
    return "python3 .claude/hooks/stop/wl_review.py --run %s --branch %s --repo %s" % (
        sha,
        branch,
        label,
    )


def mark_commands(finding_id, holder=""):
    """The ways out of an open finding: the three resolutions, then the in-flight route.

    The fourth line is the stand-down branch_state already honours (`blocking_in_flight`): a live `[>]` item whose text, last note or lease note names the finding turns its block into a note. Without the line the lead could not find that route from the block it was given (agent/plans/PLAN-stop-hook-retro-20261125.md friction 1). `holder`, when given, is the one live `[>]` item of this session; with several the caller leaves it empty, since the finding belongs to whichever writer is fixing it.
    """
    return (
        "worklist.py --review-mark <me> %s fixed <sha-of-the-fix>" % finding_id,
        "worklist.py --review-mark <me> %s not-a-bug <evidence citing path:line or a sha>"
        % finding_id,
        "worklist.py --review-mark <me> %s waived #<operator-only item naming %s> ASKED:<YYYY-MM-DDTHH:MM>Z"
        % (finding_id, finding_id),
        "in flight with a live writer: worklist.py --update <me> %s '%s ...' (the finding waits as a note while that worker is live)"
        % (holder or "<its [>] item>", finding_id),
    )


def triage_command(f):
    """D5 step 1: one new worklist item per deferred finding, through the triage verb, so its verdict names the next step."""
    claim = " ".join(f.claim.replace("'", "").split())[:160]
    return "worklist.py --triage <me> '%s %s:%d: %s'" % (f.id, f.file, f.line, claim)


# D5: the order a deferred finding is settled in. A deferral is unfinished work; nothing parks it.
DEFERRAL_ORDER = (
    "then by the triage verdict:",
    "  INLINE: fix it, commit, then worklist.py --review-mark <me> <finding-id> fixed <sha-of-the-fix>",
    "  PLAN+SUBAGENT: a Plan agent writes agent/plans/PLAN-<slug>.md, a leased writer fixes it this session, then worklist.py --review-mark <me> <finding-id> fixed <sha>",
    "  OPERATOR-ONLY: AskUserQuestion, then worklist.py --review-mark <me> <finding-id> waived #<triage-item> ASKED:<YYYY-MM-DDTHH:MM>Z",
    "  or, when a re-read shows no defect: worklist.py --review-mark <me> <finding-id> not-a-bug <evidence citing path:line or a sha>",
)


def deferral_lines(rows):
    """The finding line and its triage command for each deferred finding, then the order once."""
    if not rows:
        return []
    out = []
    for _p, f in rows:
        out.append(
            "DEFERRED [%s] %s %s:%d -- %s" % (f.severity, f.id, f.file, f.line, f.claim[:160])
        )
        out.append("    " + triage_command(f))
    out.extend("  " + line for line in DEFERRAL_ORDER)
    return out


def describe(st, limit=5):
    """The human lines for a state: what blocks, what is advisory, what to run."""
    out = []
    for path, err in st["malformed"][:limit]:
        out.append(
            "MALFORMED %s: %s%s" % (path.name, err, " (line %d)" % err.line if err.line else "")
        )
    for _path, f in st["blocking"][:limit]:
        out.append("OPEN [%s] %s %s:%d -- %s" % (f.severity, f.id, f.file, f.line, f.claim[:160]))
        out.extend("    " + c for c in mark_commands(f.id))
    # Every deferral is listed, not `limit` of them: each is a refusal on its own, and a --check that names some of them hides the rest.
    out.extend(deferral_lines(st.get("deferred", [])))
    for label, sha in st["uncovered"][:limit]:
        out.append("UNREVIEWED %s %s: %s" % (label, sha[:8], run_command(label, sha, st["branch"])))
    for label, sha in st["in_flight"][:limit]:
        out.append(
            "IN FLIGHT %s %s: a reviewer is running (log: %s)"
            % (label, sha[:8], state_dir() / "logs" / ("%s.log" % sha))
        )
    for _path, r in st["failed"][:limit]:
        out.append(
            "FAILED %s %s: %s; retry: %s"
            % (r.repo, r.sha8, r.verdict, run_command(r.repo, r.sha, st["branch"]))
        )
    for _path, r in st["failed_stuck"][:limit]:
        out.append(
            "FAILED x%d %s %s: %s (no longer blocks a push)"
            % (r.attempt, r.repo, r.sha8, r.verdict)
        )
    if st["uncommitted"]:
        out.append(
            "UNRECORDED %d finished review file(s) not committed: worklist.py --review-commit <me>"
            % len(st["uncommitted"])
        )
    if st["advisory"]:
        out.append(
            "advisory: %d open finding(s) below %s: %s"
            % (
                len(st["advisory"]),
                "the block threshold",
                ", ".join(f.id for _p, f in st["advisory"][:12]),
            )
        )
    return out


def recordable(st):
    """What `--review-commit` would record: review files that are finished (or failed past FAIL_OPEN_AFTER) and not committed, a dirty ledger, and a deleted tracked `.md`. The ledger needs no lock test: a line is appended only once its verdict is final, before `release_lock` runs."""
    done = {
        p
        for p, r in st["reviews"]
        if p.suffix == ".md" and (r.finished() or r.attempt >= FAIL_OPEN_AFTER)
    }
    out = []
    for p in st["uncommitted"]:
        record_now = p.name == LEDGER_NAME or not p.exists()
        if record_now or (p in done and not lock_live(p.stem)):
            out.append(p)
    return out


def push_refusals(st, console_push=True):
    """The reasons a push of this branch must wait, in the order to fix them. Empty means the push may go."""
    reasons = []
    if st["malformed"]:
        reasons.append("malformed")
    if st["blocking"]:
        reasons.append("blocking")
    if st.get("deferred"):
        reasons.append("deferred")
    if st["uncovered"]:
        reasons.append("uncovered")
    if st["in_flight"]:
        reasons.append("in_flight")
    if st["failed"]:
        reasons.append("failed")
    if console_push and recordable(st):
        reasons.append("uncommitted")
    return reasons


CHECK_COMMAND = "python3 .claude/hooks/stop/wl_review.py --check"


def _ref_age(root, ref, now=None):
    """How long ago `ref` last moved, from its reflog ("12 min ago"), or "at an unknown time" when the reflog holds no entry."""
    out = git_out(root, "log", "-g", "-1", "--date=unix", "--format=%gd", ref)
    m = re.search(r"@\{(\d+)\}", out or "")
    if not m:
        return "at an unknown time"
    secs = max(0, int((now if now is not None else time.time()) - int(m.group(1))))
    if secs < 3600:
        return "%d min ago" % (secs // 60)
    if secs < 172800:
        return "%d h ago" % (secs // 3600)
    return "%d days ago" % (secs // 86400)


def check_state(root, branch, label="console", cfg=None, expected_tip=""):
    """(reasons, lines) for the merge-and-ready precondition: every commit since the base has a review record in `agent/reviews/<branch>/` with no open blocking finding (at or above `block_at`, or of class `security` at any severity) and no deferred finding, and every record is committed. Empty `reasons` means the branch is clean. Local only: no network call.

    THE TIP IS NAMED, AND CAN BE PINNED (finding 71afd29f.3). A branch judged at `origin/<branch>` is judged at this clone's remote-tracking ref, which no fetch refreshes here, so the output names that ref, its sha and when it last moved. `expected_tip` (the PR's `headRefOid`, which block_admin_merge already reads with its `gh pr view`; `--expect-tip <sha>` on the CLI) pins it: a walked tip that does not contain that commit refuses as `stale-tip`, so commits the PR would merge are never judged by their absence.

    The coverage walk reads `merge-base(origin/main, tip)..tip`. A console branch that is not checked out at `root` is judged at its pushed tip `origin/<branch>` (a PR merges what was pushed); only a branch with no pushed ref refuses (`not-checked-out`), rather than judging the wrong commits. `main` is never judged at its pushed tip, so an unchecked-out main keeps the refusal. `label` names the repository whose commits are walked (the console, or a submodule whose review records live in the console's directory for the same branch).
    """
    if not branch:
        return ["no-branch"], [
            "no branch to judge: pass --branch, or check out the PR's head branch"
        ]
    tip = "HEAD"
    if label in ("console", None) and branch != "main" and current_branch(root) != branch:
        # THE PUSHED TIP STANDS IN. A PR merges what was pushed, so a branch that is not checked out (parked work moved onto the next branch, 2026-10-08) is judged at origin/<branch>; only a branch with no pushed ref still refuses.
        pushed = "origin/%s" % branch
        if git_out(root, "rev-parse", "-q", "--verify", "%s^{commit}" % pushed):
            tip = pushed
    if label in ("console", None) and tip == "HEAD" and current_branch(root) != branch:
        return (
            ["not-checked-out"],
            [
                "the branch %s is not checked out at %s, so its commits cannot be walked here; check it out and re-run: %s --branch %s"
                % (branch, root, CHECK_COMMAND, branch)
            ],
        )
    tip_lines = []
    if tip != "HEAD":
        tip_lines.append(
            "judged at %s %s: the remote-tracking ref, last moved %s; no fetch runs here (git fetch origin %s refreshes it; --expect-tip <sha> pins it to the PR head)"
            % (
                tip,
                git_out(root, "rev-parse", "--short=12", tip),
                _ref_age(root, "refs/remotes/" + tip),
                branch,
            )
        )
    # The pin applies to the console's tip only: a submodule label is walked at its own checkout's HEAD (branch_state's `walk_tip`), never at a console remote-tracking ref, and the PR head of a submodule PR is a commit of that other repository, which the console's tip cannot contain. block_admin_merge still passes it for private/* PRs; it is ignored there by design.
    if expected_tip and label in ("console", None):
        walked = git_out(root, "rev-parse", "-q", "--verify", "%s^{commit}" % tip)
        if not walked or git(root, "merge-base", "--is-ancestor", expected_tip, walked)[0] != 0:
            return (
                ["stale-tip"],
                [
                    *tip_lines,
                    "the PR head %s is not contained in the walked tip %s (%s), so commits the PR merges would go unjudged; git fetch origin %s and re-run: %s --branch %s --expect-tip %s"
                    % (
                        expected_tip[:12],
                        tip,
                        (walked or "unresolved")[:12],
                        branch,
                        CHECK_COMMAND,
                        branch,
                        expected_tip,
                    ),
                ],
            )
    # label None judges every repository branch_state walks by default (the console plus each one a review names), plus branch_repos()
    # for a submodule review in flight; replacing the default with branch_repos() alone dropped a reviewed repo (efed9e0c7). The CLI's --check
    # passes it: with `{"console"}` it printed "clean" while a submodule commit's review was still in flight (2026-10-02, renet
    # 3ca4821f), which block_unverified_push then refused.
    if label is None:
        st = branch_state(root, branch, cfg, extra_repos=branch_repos(root, branch), tip=tip)
    else:
        st = branch_state(root, branch, cfg, repos={label}, tip=tip)
    return push_refusals(st), tip_lines + describe(st, limit=8)


def _malformed_remedy(path, err, branch):
    """The command that rewrites a malformed record. A `.md` names its sha in its file name; a ledger line names it in its own `sha` key, when that much of it parses."""
    sha = path.stem if path.suffix == ".md" else getattr(err, "sha", "")
    if sha:
        return run_command("console", sha, branch)
    return (
        "the ledger is append-only: restore its committed text (git show HEAD:%s) and re-review the commit"
        % (pathlib.Path(REVIEWS_REL, path.parent.name, path.name))
    )


def open_blocking_ids(st):
    """The ids of the open findings the Stop hook would block on: at or above the block threshold and named by no leased `[>]` item. The lease reading (`wl_worktrees.review_fixes`) is asked about these alone, so a clean branch costs it nothing."""
    fixing = {f.id for _p, f in st.get("blocking_in_flight", [])}
    return [f.id for _p, f in st["blocking"] if f.id not in fixing]


def _lease_fix_line(f, fix, me):
    """The note line of an open finding whose fix sits in an unlanded lease: the lease, the commit and the command that lands it. A peer's lease is named as that session's to land."""
    owner = str(fix.get("owner") or "")
    mine = not owner or not me or owner.startswith(me) or me.startswith(owner)
    whose = "" if mine else ", session %s's to land" % owner
    return (
        "OPEN [%s] %s %s:%d: its fix sits in unlanded lease %s (commit %s%s), so this waits on the landing, which marks it fixed: ./run.sh worktree land %s --all --me %s; push and merge still refuse it"
        % (
            f.severity,
            f.id,
            f.file,
            f.line,
            fix.get("lease", ""),
            str(fix.get("sha") or "")[:12],
            whose,
            fix.get("lease", ""),
            (me if mine else owner) or "<me>",
        )
    )


def stop_texts(st, limit=5, holders=(), lease_fixes=None, me=""):
    """(block, malformed, note) for the Stop hook: the `commit-review` block, the `commit-review-malformed` block and the advisory, each "" when there is nothing to say.

    `holders` are the ids of this session's `[>]` items whose worker is verified live: the open-finding block lists every one of them once, and names the item in the in-flight line only when exactly one is live, since with several the finding belongs to whichever writer is fixing it.
    `lease_fixes` is `wl_worktrees.review_fixes`' answer, {finding id: {"lease", "sha", "owner", ...}}: an open finding whose fix commit sits in an unlanded lease leaves the block for a note naming the lease and its land command (`me` is the stop's session prefix). The work left is the landing, which the lease's own check orders; blocking on the finding as well kept a stop red for the length of a landing that already carried the fix.
    """
    lease_fixes = lease_fixes or {}
    # Each id once, in the order given: a repeated holder id is one live item, and counting it twice would hide the single-item case.
    holders = list(dict.fromkeys(h for h in holders or () if h))
    block = malformed = ""
    if st["malformed"]:
        malformed = (
            "PER-COMMIT REVIEW FILE(S) MALFORMED in %s. A file that does not parse, or whose Body-Sig no longer matches its findings, is what a hand edit looks like. Re-review the commit to rewrite it:\n  %s"
            % (
                st["dir"],
                "\n  ".join(
                    "%s: %s%s -- %s"
                    % (
                        p.name,
                        err,
                        " (line %d)" % err.line if getattr(err, "line", 0) else "",
                        _malformed_remedy(p, err, st["branch"]),
                    )
                    for p, err in st["malformed"][:limit]
                ),
            )
        )
    parts = []
    # The same wait stand-down for an open finding: one named by a leased `[>]` item waits on its writer; push and merge still refuse it.
    fixing = {f.id for _p, f in st.get("blocking_in_flight", [])}
    in_lease = [(p, f) for p, f in st["blocking"] if f.id not in fixing and f.id in lease_fixes]
    open_blocking = [
        (p, f) for p, f in st["blocking"] if f.id not in fixing and f.id not in lease_fixes
    ]
    if open_blocking:
        lines = []
        for _p, f in open_blocking[:limit]:
            lines.append("[%s] %s %s:%d -- %s" % (f.severity, f.id, f.file, f.line, f.claim[:160]))
            lines.extend(
                "    " + c for c in mark_commands(f.id, holders[0] if len(holders) == 1 else "")
            )
        if holders:
            lines.append("live [>] item(s) of this session: %s" % ", ".join(holders))
        parts.append(
            "OPEN PER-COMMIT REVIEW FINDING(S) at or above the block threshold on %s (%d). Fix each and mark it fixed, record why it is not a bug, or, for an operator-only triage, waive it with the operator's ASKED: answer. A finding a live writer is already fixing waits as a note once its leased [>] item names it, and so does one whose fix commit in an unlanded lease names it (a `Fixes-Review: <finding id>` trailer):\n  %s"
            % (st["branch"], len(open_blocking), "\n  ".join(lines))
        )
    in_flight = {f.id for _p, f in st.get("deferred_in_flight", [])}
    waiting = [(p, f) for p, f in st.get("deferred", []) if f.id not in in_flight]
    if waiting:
        parts.append(
            "DEFERRED PER-COMMIT REVIEW FINDING(S) on %s (%d). A deferral is unfinished work: push and merge refuse it at any severity (agent/plans/PLAN-deferred-findings-block-merge.md). Triage each one, then fix it this session:\n  %s"
            % (st["branch"], len(waiting), "\n  ".join(deferral_lines(waiting)))
        )
    block = "\n\n".join(parts)
    rest: dict = dict(st, malformed=[], blocking=[], deferred=[])
    note_lines = describe(rest, limit)
    # The wait stand-down (D5): a deferral whose triage item is leased to a writer is a note while the writer works; push and merge still refuse it.
    note_lines += [
        "DEFERRED [%s] %s %s:%d: its triage item is leased [>], so this waits on the writer; push and merge still refuse it"
        % (f.severity, f.id, f.file, f.line)
        for _p, f in st.get("deferred_in_flight", [])
    ]
    note_lines += [
        "OPEN [%s] %s %s:%d: an item naming it is leased [>], so this waits on the writer; push and merge still refuse it"
        % (f.severity, f.id, f.file, f.line)
        for _p, f in st.get("blocking_in_flight", [])
    ]
    note_lines += [_lease_fix_line(f, lease_fixes[f.id], me) for _p, f in in_lease]
    note = (
        ("Per-commit reviews on %s:\n  %s" % (st["branch"], "\n  ".join(note_lines)))
        if note_lines
        else ""
    )
    return block, malformed, note


def session_start_line(root, branch, cfg=None):
    """One block for SessionStart: the branch's review state, from disk only (plus local git)."""
    if not branch:
        return ""
    try:
        st = branch_state(root, branch, cfg)
    except Exception as exc:
        return "Per-commit reviews for %s could not be read (%s: %s)." % (
            branch,
            type(exc).__name__,
            exc,
        )
    lines = describe(st)
    if not lines:
        return ""
    return "Per-commit reviews for %s (agent/reviews/%s/, %d record(s)):\n  %s" % (
        branch,
        branch_slug(branch),
        len(st["reviews"]),
        "\n  ".join(lines),
    )


def surface_new(root, branch, session_id, cfg=None):
    """Lines for review records that FINISHED since this session last heard of them (the next-turn channel while the Stop hook is off). Marks them seen: a `.md` by its mtime, a ledger line by `clean.jsonl:<sha>`, so one append never re-surfaces the lines before it. Every fresh ledger line shares ONE line of output."""
    d = branch_dir(root, branch)
    if not session_id or not d.is_dir():
        return []
    seen_path = state_dir() / "seen" / ("%s.json" % re.sub(r"[^A-Za-z0-9_-]", "_", session_id[:36]))
    try:
        seen = json.loads(seen_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        seen = {}
    if not isinstance(seen, dict):
        seen = {}
    fresh = []
    for path in sorted(d.glob("*.md")):
        try:
            mtime = path.stat().st_mtime
        except OSError:
            continue
        if seen.get(path.name) == mtime:
            continue
        seen[path.name] = mtime
        fresh.append(path)
    fresh_clean = []
    for review in read_ledger(d / LEDGER_NAME)[0]:
        key = "%s:%s" % (LEDGER_NAME, review.sha)
        if seen.get(key):
            continue
        seen[key] = True
        fresh_clean.append(review)
    if not fresh and not fresh_clean:
        return []
    write_atomic(seen_path, json.dumps(seen))
    cfg = cfg or load_config(root)
    block_rank = SEV_RANK[cfg["block_at"]]
    lines = []
    if fresh_clean:
        names = " ".join(r.sha8 for r in fresh_clean[:8])
        more = len(fresh_clean) - 8
        lines.append(
            "%d clean review(s) appended to %s: %s%s"
            % (
                len(fresh_clean),
                pathlib.Path(REVIEWS_REL, branch_slug(branch), LEDGER_NAME),
                names,
                " and %d more" % more if more > 0 else "",
            )
        )
    for path in fresh:
        review, err = read_review(path)
        if review is None:
            lines.append("review %s is MALFORMED: %s" % (path.name, err))
            continue
        opened = [f for f in review.findings if f.resolution_kind() == "open"]
        blocking = [f for f in opened if finding_blocks(f, block_rank)]
        security = sum(1 for f in opened if f.klass == SECURITY_CLASS)
        lines.append(
            "review %s (%s): %s, %d open finding(s), %d at or above %s%s"
            % (
                review.sha8,
                review.repo,
                review.verdict,
                len(opened),
                len(blocking),
                cfg["block_at"],
                (" or of class security (%d, blocking at any severity)" % security)
                if security
                else "",
            )
        )
        for f in blocking[:5]:
            lines.append(
                "  [%s] %s %s:%d -- %s" % (f.severity, f.id, f.file, f.line, f.claim[:200])
            )
            lines.extend("    " + c for c in mark_commands(f.id))
        # A claim the existence oracle closed is named on every surfacing, so a refutation is never silent; the evidence is the record's Resolution line.
        lines.extend(
            "  refuted by the existence oracle: [%s] %s %s:%d -- %s"
            % (f.severity, f.id, f.file, f.line, f.claim[:120])
            for f in review.findings
            if f.oracle_refuted()
        )
    # HELD DURING A PICK SEQUENCE (PLAN-landing-all.md D5, box RV1). A cherry-pick, a sequencer or a live `land --all` commits the review records itself, so telling the lead to commit them mid-sequence sends it to commit into a half-landed tree.
    active, land_problems = pick_sequence_state(root)
    lines.extend(
        "a land record could not be read, so no landing is assumed: %s" % p for p in land_problems
    )
    if not active:
        lines.append(
            "Review records (the ledger and any `<sha>.md`) ride the next commit (`git commit -F <msg> -- <paths> %s/`) or `worklist.py --review-commit <me>`; a push waits until they are committed."
            % pathlib.Path(REVIEWS_REL, branch_slug(branch))
        )
    return lines


LAND_LOCK = "rediacc-land.lock"
# A landing releases the lock while its check runs and leaves `rediacc-land.check.<pid>` (`<pid> <start ticks> <label>`) for that time; `.ci/rediacc_ci/dev/land_phase.py` writes it and holds the format. Read here without that module, as the lock is.
LAND_CHECK_PREFIX = "rediacc-land.check."
# The flags of a landing that picks and commits; the dry reading (`land <id>` alone) changes nothing.
LAND_TOOL_FLAGS = ("--all", "--batch", "--batch-all")


def _boxaudit():
    """`wl_boxaudit`, which holds the /proc readers and the landing tool's argv (a3b408bdd9, review 62bba439.1); imported only once a land record exists, so a quiet repository pays nothing for it."""
    import wl_boxaudit

    return wl_boxaudit


def land_tool_live(pid, root, proc="/proc", start=None, now=None, max_min=None):
    """`(live, problem)` for the pid a land record names. `live` is True only when the pid is the landing tool of this checkout right now: argv[1:5] is `-m rediacc_ci worktree land` under a python argv[0] and a python exe, with `--all`, `--batch` or `--batch-all` after it, its cwd at or under `root`, started under `max_min` minutes ago (`wl_boxaudit.BATCH_LAND_MAX_MIN` by default) and, when `start` is given, started at those clock ticks. A gone pid, a zombie, another program (a reused pid, or a process that only carries the words somewhere in its argv) and a stale one are `(False, None)`. A live pid whose argv, exe, cwd or start cannot be read is `(False, problem)`: it relaxes nothing and the caller names it (review 62bba439.1 swept to this reader)."""
    ba = _boxaudit()
    max_min = ba.BATCH_LAND_MAX_MIN if max_min is None else max_min
    where = os.path.join(proc, str(pid))
    if not os.path.isdir(where):
        return False, None
    try:
        argv = ba._proc_argv(proc, pid)
        if not argv:
            return False, None
        exe = os.path.basename(os.readlink(os.path.join(where, "exe")))
        cwd = os.path.realpath(os.readlink(os.path.join(where, "cwd")))
    except OSError as exc:
        if not os.path.isdir(where):
            return False, None
        return False, "pid %d could not be read (%s: %s)" % (pid, type(exc).__name__, exc)
    if not os.path.basename(argv[0]).startswith("python") or not exe.startswith("python"):
        return False, None
    if tuple(argv[1:5]) != ba.LAND_TOOL_ARGV or not any(f in argv[5:] for f in LAND_TOOL_FLAGS):
        return False, None
    root_real = os.path.realpath(str(root))
    if cwd != root_real and not cwd.startswith(root_real + os.sep):
        return False, None
    if start is not None:
        ticks = ba._start_ticks(proc, pid)
        if ticks is None:
            return False, "the start time of pid %d could not be read" % pid
        if ticks != start:
            return False, None
    age = ba._proc_age_min(proc, pid, time.time() if now is None else now)
    if age is None:
        return False, "the age of pid %d could not be read" % pid
    if age > max_min:
        return False, None
    return True, None


def land_lock_state(lock, root, proc="/proc", now=None):
    """`(live, problems)` for `lock` (written by `worktree land`, `<pid> <label>`): live while its pid is the landing tool of `root` (`land_tool_live`). A missing file is `(False, [])`. A lock that exists and cannot be read or decoded, or whose first word is no usable pid (empty, not ASCII digits, zero), is `(False, [problem])`: an unreadable record relaxes nothing (review 62bba439.1)."""
    try:
        words = pathlib.Path(lock).read_text(encoding="utf-8").split()
    except FileNotFoundError:
        return False, []
    except (OSError, ValueError) as exc:
        return False, [
            "the land lock %s could not be read (%s: %s)" % (lock, type(exc).__name__, exc)
        ]
    if not words or not (words[0].isascii() and words[0].isdigit()) or int(words[0]) == 0:
        return False, ["the land lock %s holds no `<pid> <label>` line" % lock]
    live, problem = land_tool_live(int(words[0]), root, proc=proc, now=now)
    return live, [problem] if problem else []


def check_phase_state(common, root, proc="/proc", now=None):
    """`(live, problems)`: live when a check marker under `common` names a pid that is the landing tool of `root` at the start ticks the marker recorded (`land_tool_live`). A marker of a gone, reused or unrelated pid is stale. A marker that cannot be read or parsed, or that recorded no start ticks (`0`, /proc could not say when it was written), relaxes nothing and is named in `problems`."""
    problems = []
    for marker in sorted(pathlib.Path(common).glob(LAND_CHECK_PREFIX + "*")):
        try:
            words = marker.read_text(encoding="utf-8").split()
        except FileNotFoundError:
            continue
        except (OSError, ValueError) as exc:
            problems.append(
                "the check marker %s could not be read (%s: %s)" % (marker, type(exc).__name__, exc)
            )
            continue
        if len(words) < 2 or not (
            words[0].isascii() and words[0].isdigit() and words[1].isascii() and words[1].isdigit()
        ):
            problems.append("the check marker %s holds no `<pid> <start> <label>` line" % marker)
            continue
        pid, start = int(words[0]), int(words[1])
        if not start:
            problems.append(
                "the check marker %s records no start time, so pid %d cannot be shown to be its landing"
                % (marker, pid)
            )
            continue
        live, problem = land_tool_live(pid, root, proc=proc, start=start, now=now)
        if problem:
            problems.append(problem)
        if live:
            return True, problems
    return False, problems


def pick_sequence_state(root, proc="/proc", now=None):
    """`(active, problems)`: active while `root` is inside a pick sequence: a `CHERRY_PICK_HEAD`, a `sequencer` directory, a `<git-common-dir>/rediacc-land.lock` naming the live landing tool of this checkout (PLAN-landing-all.md D5), or a landing of it in its check phase, which holds no lock and still commits the records itself. A land record that cannot be read is in `problems` and holds nothing."""
    root = pathlib.Path(root)
    rc, out = git(
        root,
        "rev-parse",
        "--git-path",
        "CHERRY_PICK_HEAD",
        "--git-path",
        "sequencer",
        "--git-common-dir",
    )
    if rc != 0:
        return False, []
    paths = [root / p for p in out.splitlines() if p.strip()]
    if len(paths) != 3:
        return False, []
    pick_head, sequencer, common = paths
    if pick_head.exists() or sequencer.is_dir():
        return True, []
    lock_live, problems = land_lock_state(common / LAND_LOCK, root, proc=proc, now=now)
    if lock_live:
        return True, problems
    phase_live, more = check_phase_state(common, root, proc=proc, now=now)
    return phase_live, problems + more


# --------------------------------------------------------------------------- the verbs (sections 5 and 6)


def find_finding(root, branch, finding_id):
    """(path, review, finding) or raise ValueError naming why."""
    d = branch_dir(root, branch)
    hits: list[tuple[pathlib.Path, Review, Finding]] = []
    for path in sorted(d.glob("%s*.md" % finding_id.split(".")[0])) if d.is_dir() else []:
        review, err = read_review(path)
        if review is None:
            raise ValueError("%s is malformed (%s); it cannot be marked" % (path, err))
        hits.extend((path, review, f) for f in review.findings if f.id == finding_id)
    if len(hits) != 1:
        raise ValueError(
            "finding %s matches %d review file(s) in %s; expected exactly 1"
            % (finding_id, len(hits), d)
        )
    return hits[0]


# A `path:line` citation is found WITHOUT a regular expression over the path: the evidence is cut on one class of separator characters (a single-class split cannot backtrack) and each token is read with string operations, so no input makes the scan superlinear. Any path spelling counts, extension or not: `Dockerfile:83` and `Makefile:12` are files too, and an earlier pattern that demanded a dot-extension refused evidence naming one (2026-10-11).
CITE_SEPARATORS = re.compile(r"[^A-Za-z0-9_./:-]+")
# A cited file is read no further than this many CHARACTERS (not bytes: the file is read as text), in chunks, stopping at the cited line. The check needs to know the line exists, not the file's size, and a tracked link may point at something very large. A line beyond the bound cites nothing.
CITE_READ_CAP = 8 * 1024 * 1024
CITE_CHUNK = 64 * 1024
# A token is cut on its colons into at most this many parts, which bounds the candidates one token can yield.
CITE_PARTS_CAP = 8
# What may follow a line number inside its token: nothing, a column (`:5`), a range (`-14`) or a sentence's full stop. The separators that split the evidence into tokens (a comma, a bracket, a space) never appear inside one.
CITE_AFTER_LINE = (":", "-", ".")


def _cited_paths(evidence):
    """Every (path, line) a `path:line` token of `evidence` could mean.

    A colon followed by digits is a line number when the digits end the token or are followed by a column, a range or a full stop, and the path is any run of the parts before it. So the usual spellings all cite: `a.py:12`, a column `a.py:12:5`, a range `a.py:12-14`, and a label glued on, `Evidence:a.py:1`. `_citation_ok` keeps the candidates that are files. A token holding `://` is a URL and cites nothing, port or not. The path must hold a letter: `10:35` and `3:1` are a clock time and a ratio, so a file whose whole path is digits and punctuation is not citable by path:line and is cited by a sha instead.
    """
    out = []
    for token in CITE_SEPARATORS.split(evidence):
        if "://" in token:
            continue
        parts = token.split(":", CITE_PARTS_CAP - 1)
        for i in range(1, len(parts)):
            digits = "".join(itertools.takewhile(str.isdigit, parts[i]))
            rest = parts[i][len(digits) :]
            if not digits or (rest and not rest.startswith(CITE_AFTER_LINE)):
                continue
            for j in range(i):
                path = ":".join(parts[j:i])
                if any(c.isalpha() for c in path):
                    out.append((path, int(digits)))
    return out


def _lines_upto(handle, number, cap):
    """(whether `handle` holds line `number` within its first `cap` characters, characters read). Read a chunk at a time and stop at the cited line, counting lines as `str.splitlines` does. Each chunk is split once on its own: only two facts cross a chunk boundary (a line is still open; the chunk ended in a carriage return whose line feed may follow), so a long unterminated line costs one pass, not one per chunk."""
    count = read = 0
    open_line = pending_cr = False
    while read < cap:
        chunk = handle.read(min(CITE_CHUNK, cap - read))
        if not chunk:
            break
        read += len(chunk)
        if pending_cr and chunk.startswith("\n"):
            # The second half of a `\r\n` whose `\r` already ended a line in the chunk before.
            chunk = chunk[1:]
        pending_cr = chunk.endswith("\r")
        pieces = chunk.splitlines(keepends=True)
        if pieces:
            last = pieces[-1]
            whole = len(last.splitlines()[0]) < len(last)
            count += len(pieces) if whole else len(pieces) - 1
            open_line = not whole
        # A started line exists: an open line is line `count + 1` already.
        if count + (1 if open_line else 0) >= number:
            return True, read
    return count + (1 if open_line else 0) >= number, read


def _has_line(path, number):
    """Whether the file at `path` holds line `number` within its first CITE_READ_CAP characters. Lines are counted as `str.splitlines` counts them (a form feed or U+2028 ends a line too), which is how the check counted before its scan was rewritten; a line-by-line read of the handle would count only newlines."""
    if number < 1:
        return False
    with open(path, encoding="utf-8", errors="replace", newline="") as handle:
        return _lines_upto(handle, number, CITE_READ_CAP)[0]


CITE_SHA = re.compile(r"\b([0-9a-f]{7,40})\b")


def _superproject_prefix(repo):
    """`private/account/` when `repo` is a submodule checked out at that path of its superproject, else "". A finding of a submodule commit is read from the console root, so its evidence often cites `private/account/src/x.ts:12`; without this only the submodule-relative `src/x.ts:12` resolved (worklist #37f915ff: the renet form seemed to work only because its evidence also named a renet sha). Both sides are realpaths, so a symlinked checkout still yields its prefix."""
    sup = git_out(repo, "rev-parse", "--show-superproject-working-tree")
    if not sup:
        return ""
    sup_real, repo_real = os.path.realpath(sup), os.path.realpath(repo)
    if repo_real == sup_real or os.path.commonpath([sup_real, repo_real]) != sup_real:
        return ""
    return os.path.relpath(repo_real, sup_real).replace(os.sep, "/") + "/"


def _cites_line(root, cited, number):
    # A citation is of THIS repository: an absolute path replaces the root in a join, and `..` climbs out of it, so the path's LOCATION, normalised lexically, must sit inside the root (`/etc/hosts:1` cites nothing). Lexically, not through realpath: a tracked symlink whose target lies elsewhere is still a path of this repository.
    located = os.path.normpath(os.path.join(root, cited))
    if not located.startswith(root + os.sep):
        return False
    with contextlib.suppress(OSError):
        return os.path.isfile(located) and _has_line(located, number)
    return False


def _project_checkouts(project):
    """The console checkout and each `.gitmodules` checkout that exists on disk, as paths."""
    root = pathlib.Path(project)
    out = [str(root)]
    rc, text = git(root, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    for line in text.splitlines() if rc == 0 else []:
        parts = line.split(None, 1)
        if len(parts) == 2 and (root / parts[1].strip() / ".git").exists():
            out.append(str(root / parts[1].strip()))
    return out


def _sha_on_branch(repo, evidence):
    for m in CITE_SHA.finditer(evidence):
        full = git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % m.group(1))
        if full and git(repo, "merge-base", "--is-ancestor", full, "HEAD")[0] == 0:
            return True
    return False


def _citation_ok(repo, evidence, project=None):
    """Whether `evidence` cites a line that exists or a commit on the branch.

    A finding of a submodule commit is read in the submodule (`repo`), but its evidence is written from the console and often cites a console file (`agent/plans/X.md:188`, `packages/cli/...:71`) or a commit of ANOTHER project repository (a renet sha in a console finding). `project`, the console root, widens both to the whole project: a path also resolves inside the console checkout, and a sha counts on any project checkout's HEAD. Each is still a file holding that line, or a commit that is an ancestor of a checked-out HEAD, so a made-up citation fails as before.
    """
    root = os.path.abspath(repo)
    cited_paths = list(_cited_paths(evidence))
    if any(_cites_line(root, cited, number) for cited, number in cited_paths):
        return True
    # Only when no citation resolves as written: the console-root form of a submodule path (one git call, and a submodule directory that happens to share the prefix still resolves as written above).
    prefix = _superproject_prefix(repo) if cited_paths else ""
    if prefix and any(
        _cites_line(root, cited[len(prefix) :], number)
        for cited, number in cited_paths
        if cited.startswith(prefix)
    ):
        return True
    if _sha_on_branch(repo, evidence):
        return True
    if project is None:
        return False
    console = os.path.abspath(project)
    if console != root and any(_cites_line(console, c, n) for c, n in cited_paths):
        return True
    return any(
        _sha_on_branch(other, evidence)
        for other in _project_checkouts(project)
        if os.path.abspath(other) != root
    )


def _branch_range(repo, tip="HEAD"):
    """`merge-base(origin/main, tip)..tip`, the commits the branch carries; the whole history of `tip` when origin/main is unknown or shares no base with it."""
    base = ""
    if git_out(repo, "rev-parse", "-q", "--verify", "origin/main^{commit}"):
        base = git_out(repo, "merge-base", "origin/main", tip)
    return ("%s..%s" % (base, tip)) if base else tip


_COPY_PATCH_IDS: dict = {}


def _range_patch_ids(repo, rng):
    """`patch_ids(repo, rng)`, kept per resolved range for the life of the process: a batch of marks over one branch reads the branch's patch-ids once."""
    ends = tuple(
        git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % end) for end in rng.split("..")
    )
    key = (os.path.realpath(repo), ends)
    if key not in _COPY_PATCH_IDS:
        _COPY_PATCH_IDS[key] = patch_ids(repo, rng)
    return _COPY_PATCH_IDS[key]


def branch_copies(repo, sha, pid, tip="HEAD"):
    """The commits on the branch (`_branch_range`) that carry the reviewed commit `sha`: `[sha]` when it is an ancestor of `tip`, else every copy a rebase or a cherry-pick made of it, found by its stable patch-id `pid` and by the `(cherry picked from commit <sha>)` line `cherry-pick -x` writes. [] when the work is not on the branch at all.

    THE COPY IS SEARCHED OVER THE WHOLE BRANCH, NOT A FIXED DEPTH BELOW THE FIX (finding #48c72397, measured 2026-11-24). The earlier lookup walked 400 commits below the fix; on 1121-1, rebased onto main after PR #605 merged, the copy of d6184ab0 sat 730 commits below fix 252bab372c, and 45 genuine fixes were refused as "does not descend". A lease's commits land by `cherry-pick -x`, and that copy carries the reviewed sha in its message even when a conflict changed its patch-id.
    """
    anc = git(repo, "merge-base", "--is-ancestor", sha, tip)[0]
    if anc == 0:
        return [sha]
    if anc != 1:
        # Exit 1 is "not an ancestor"; anything else (128: the sha is missing from this repo) is a failed read, never an empty answer (finding cd54ad27.1).
        raise ValueError(
            "git merge-base --is-ancestor %s %s failed in %s (exit %s)" % (sha[:12], tip, repo, anc)
        )
    rng = _branch_range(repo, tip)
    import wl_core

    # Everything below is fixed by the reviewed sha, its patch-id and the range's two ends, so a found answer (an empty one too) is a git fact; a failed read raises and keeps nothing.
    ends = tuple(
        git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % end) for end in rng.split("..")
    )
    fact = (COPIES_FACT, sha, str(pid or ""), *ends) if all(ends) else None
    kept = wl_core.fact_get(repo, fact) if fact else None
    if kept is not None:
        return kept[1].split()
    found = _find_copies(repo, sha, pid, rng)
    if fact:
        wl_core.fact_put(repo, fact, 0, "\n".join(found))
    return found


# The key `branch_copies` keeps an answer under. The number moves when the search below or `_recut_twins` changes.
COPIES_FACT = "branch-copies-1"


def _find_copies(repo, sha, pid, rng):
    """`branch_copies`' search over the range `rng` for a commit that is not an ancestor of its tip."""
    found = []
    rc, out = git(
        repo,
        "log",
        "--format=%H",
        "--fixed-strings",
        "--grep=(cherry picked from commit %s)" % sha,
        rng,
    )
    if rc != 0:
        raise ValueError(
            "git log --grep for the cherry-pick line of %s failed in %s (exit %s)"
            % (sha[:12], repo, rc)
        )
    found.extend(out.split())
    if pid and SHA40.match(pid):
        ids = _range_patch_ids(repo, rng)
        if ids is None:
            rc, out = git(repo, "rev-list", "--no-merges", rng)
            if rc != 0:
                raise ValueError("git rev-list %s failed in %s (exit %s)" % (rng, repo, rc))
            ids = {c: patch_id(repo, c) for c in out.split()}
        found.extend(c for c, p in ids.items() if p == pid and c not in found)
    if not found:
        found.extend(_recut_twins(repo, sha, rng))
    return found


# Lines a landing appends to a lease commit's message: the cherry-pick line and the two trailers `worktree land` stamps. A lease refresh re-cuts the commit (a new sha and often a new patch-id), so the reviewed message and the landed one differ by these lines only.
_LAND_STAMP_RE = re.compile(
    r"^(?:\(cherry picked from commit [0-9a-f]{40}\)|Lease: \S+|Writer-Agent: \S+)$"
)


_LEASE_LINE_RE = re.compile(r"^Lease: \S+$", re.MULTILINE)


def _stripped_message(message):
    """`message` without the lines a landing stamps on it, and without trailing blank lines."""
    lines = [ln for ln in (message or "").splitlines() if not _LAND_STAMP_RE.match(ln.strip())]
    return "\n".join(lines).strip()


def _recut_twins(repo, sha, rng):
    """The commits of `rng` that are a lease refresh's re-cut of the reviewed commit `sha`: the same message once the lines a landing stamps are set aside (so the subject, the PR-TASK and the Plan-Box trailers all match), carrying the landing's `Lease:` trailer, though the sha and the patch-id differ. [] when no commit of the range matches; a git read that fails raises ValueError, which `_work_absent` reads as "cannot tell".

    A refresh rebases the lease's commits onto the live tip, which can change a patch-id, and `land` then cherry-picks the re-cut commit with a cherry-pick line naming the re-cut sha, not the reviewed one. Without this reading the Stop hook's open-finding check and `--review-mark` disagreed (a55a2a9d.1, 2026-12-12): one listed the finding, the other refused it as "not on this branch"."""
    rc, message = git(repo, "show", "-s", "--format=%B", sha)
    if rc != 0:
        # A failed read is no empty answer: [] would read as "no copy", and the finding would leave the blocking list (review a29853a9.1).
        raise ValueError("git show of %s failed in %s (exit %s)" % (sha[:12], repo, rc))
    want = _stripped_message(message)
    subject = want.split("\n", 1)[0]
    if not subject:
        return []
    rc, out = git(
        repo, "log", "--format=%H%x1f%B%x1e", "--fixed-strings", "--grep=%s" % subject, rng
    )
    if rc != 0:
        raise ValueError(
            "git log --grep for the re-cut twin of %s failed in %s (exit %s)" % (sha[:12], repo, rc)
        )
    twins = []
    for record in out.split("\x1e"):
        c, _, body = record.strip("\n").partition("\x1f")
        # The landing's `Lease:` trailer is the proof the copy came out of a lease: a plain rebase or cherry-pick without it is found by patch-id or by its cherry-pick line, never by its message alone.
        if c and c != sha and _LEASE_LINE_RE.search(body) and _stripped_message(body) == want:
            twins.append(c)
    return twins


def absent_verdict(repo, review, tip="HEAD"):
    """The verdict the tool computes for a reviewed commit `branch_copies` finds nowhere on the branch."""
    return (
        "reviewed commit %s is not on this branch: not an ancestor of %s, and no commit of %s carries its patch-id or a cherry-pick line naming it"
        % (review.sha8, tip, _branch_range(repo, tip))
    )


WAIVE_ASKED_RE = re.compile(r"^ASKED:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?Z$")


def names_token(text, token):
    """True when `text` names `token` as a whole token: `71afd29f.1` is not named by `71afd29f.12` or `71afd29f.1.2` (a dot before or after a word character joins tokens; a sentence-ending dot does not), nor `pr:8/F1` by `pr:8/F12` (findings b18d31bd.1 and b18d31bd.2)."""
    return re.search(r"(?<![\w.])%s(?!\w|\.\w)" % re.escape(token), text or "") is not None


def deferral_refusal(finding):
    """The D5 plan-and-fix order `mark deferred` answers with: a deferral is no longer a resolution."""
    return "\n".join(
        [
            "deferred is retired (agent/plans/PLAN-deferred-findings-block-merge.md D1): a finding is fixed before merge, always. Triage it, then fix it this session:",
            "  " + triage_command(finding),
            *("  " + line for line in DEFERRAL_ORDER),
        ]
    )


def _waive(finding_id, args, items, asked_ok):
    """The `waived #<item> ASKED:<minute>Z` resolution body after checks (a)-(c) of D3; raises ValueError naming the failed one."""
    if len(args) != 2 or not re.match(r"^#?[0-9a-f]{6,16}$", args[0]):
        raise ValueError(
            "waived takes a worklist item and the operator's answer: #<item> ASKED:<YYYY-MM-DDTHH:MM>Z"
        )
    m = WAIVE_ASKED_RE.match(args[1])
    if not m:
        raise ValueError("%r is not ASKED:<YYYY-MM-DDTHH:MM>Z" % args[1])
    item, minute = args[0].lstrip("#"), m.group(1)
    rec = (items or {}).get(item)
    if rec is None or rec[0] == "~":
        raise ValueError("worklist item #%s does not exist" % item)
    text = rec[1] if len(rec) > 1 else ""
    triage = rec[2] if len(rec) > 2 else ""
    if not names_token(text, finding_id):
        raise ValueError("worklist item #%s does not name %s in its text" % (item, finding_id))
    if triage != "operator-only":
        raise ValueError(
            "worklist item #%s has triage verdict %r, not operator-only: only an operator-only finding is waived; fix it instead (worklist.py --triage <me> --id %s ...)"
            % (item, triage or "none", item)
        )
    if asked_ok is None or not asked_ok("ASKED:%sZ" % minute):
        raise ValueError(
            "ASKED:%sZ matches no AskUserQuestion answer in this session's transcript within 300 s: ask the operator first (AskUserQuestion), then waive with that answer's minute"
            % minute
        )
    return "waived #%s ASKED:%sZ" % (item, minute)


# A claim that a test is MISSING, not one that merely mentions a test: "no test covers this", "untested", "lacks coverage". A claim about a wrong or flaky test is anchored at the test file, so the plain touch rule already closes it.
TEST_CLAIM_RE = re.compile(
    r"\b(?:untested|uncovered|unverified)\b"
    r"|\bnot (?:covered|tested|exercised|driven|asserted)\b"
    r"|\b(?:no|not|never|without|lacks?|lacking|missing|absent|zero)\b[^.;]{0,80}?\b(?:tests?|coverage)\b"
    r"|\b(?:tests?|coverage)\b[^.;]{0,40}?\b(?:missing|absent|lacks?)\b",
    re.IGNORECASE,
)
# The refusal names the escape a test-only fix needs: a claim worded without "untested" or "no test" (a red suite, a missing control) is still closed by a test, when the mark names it.
TEST_OPTION_HINT = "; when the fix is a test, name it: `--review-mark <me> <id> fixed <sha> --test <repo-relative test path>`"
# `*-selftest.ts` / `*_selftest.py` are this repo's standalone selftests (scripts/gates/check-standalone-selftests.ts runs them), tests by definition.
_TEST_PATH_RE = re.compile(
    r"(^|/)(tests?|__tests__)/|(^|/)test[_-][^/]*$|[_.-]tests?\.[A-Za-z]+$|\.(test|spec)\.[A-Za-z]+$|[_.-]selftest\.[A-Za-z]+$"
)


def is_test_path(path):
    """True for a path that names a test file (a tests/ directory, test_*, *_test.*, *.test.*, *.spec.*, and a standalone selftest named `*-selftest.*`, `*_selftest.*` or `*.selftest.*`)."""
    return bool(_TEST_PATH_RE.search(path))


def is_selftest_host(repo, rev, path):
    """True for a file whose own `--selftest` mode is its test suite and that a tracked test already runs, both judged at `rev`, the reviewed commit, so a fix cannot make its own file a test host by adding the text (scripts/pins/pins.ts, run by tests/gates/test_gate_pin_cli.py through paths.from_root). The test must name the file as a whole token: its basename quoted, after whitespace or after a path separator (so a full path matches too), and never as the prefix of a longer name such as host.ts.bak."""
    rc, text = git(repo, "show", "%s:%s" % (rev, path))
    if rc != 0 or "--selftest" not in text:
        return False
    base = pathlib.PurePosixPath(path).name
    token = re.compile(r"(?:^|[\"'/\s])%s(?:[\"'\s,)]|$)" % re.escape(base), re.MULTILINE)
    rc, hits = git(repo, "grep", "-l", "-F", base, rev, "--")
    if rc != 0:
        return False
    for hit in hits.splitlines():
        name = hit.split(":", 1)[1] if ":" in hit else hit
        if name == path or not is_test_path(name):
            continue
        rc, body = git(repo, "show", "%s:%s" % (rev, name))
        if rc == 0 and "selftest" in body and token.search(body):
            return True
    return False


def _norm_stem(path):
    """The anchored file's name without directory or extension, lowercased and with `-` read as `_`."""
    return pathlib.PurePosixPath(path).stem.lower().replace("-", "_")


_NUMERIC_PREFIX_RE = re.compile(r"^\d+_")


def related_test(test_path, anchored):
    """Whether `test_path` is the test of the anchored file: its basename carries the anchored file's stem as a whole token (`wl_roster.py` is tested by `test_wl_roster.py` or `test_wl_roster_plans.py`), or the stem without a leading `_` or `wl_` when that is at least 4 characters (`test_roster.py` closes `wl_roster.py`). A gate `check_<stem>.py` is also closed by a test carrying `<stem>` (`test_gate_<stem>.py`), the `check_` prefix being no part of the test's name; the 4-character minimum above applies to that `<stem>` too, so `check_io.py` is not closed by `test_gate_io.py`.
    A leading migration number is dropped from the stem first (`0090_partner_org.sql` is tested by `test_partner_org.py`). A test whose name carries none of these forms never closes this finding."""
    stem = _norm_stem(anchored)
    name = pathlib.PurePosixPath(test_path).name.lower().replace("-", "_")
    # The repo names a private module's test without its leading `_` (`test_x_predicate.py` for a private `_x.py`) and a stop-hook module's without `wl_` (`test-x.py` for `wl_x.py`); a stripped stem shorter than 4 characters is not read, so `wl_io.py` does not claim `test_io_x.py`.
    bare = stem.lstrip("_")
    bare = bare.removeprefix("wl_")
    # A gate `check_<stem>.py` is tested by `test_gate_<stem>.py` (or `test_<stem>.py`): the `check_` prefix is not part of the test's name.
    bare = bare.removeprefix("check_")
    # A migration's number is no part of its test's name (`0090_partner_org.sql` is tested by `partner-org-migration.test.ts`).
    bare = _NUMERIC_PREFIX_RE.sub("", bare)
    stems = {stem} | ({bare} if len(bare) >= 4 else set())
    # A component file is named in CamelCase and its test in kebab case (`AiChat.tsx` is tested by `ai-chat-page.test.tsx`): the stem split at each lower-to-upper boundary is read too.
    camel = (
        re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", pathlib.PurePosixPath(anchored).stem)
        .lower()
        .replace("-", "_")
    )
    if camel != stem and len(camel) >= 4:
        stems.add(camel)
    # The stem stands as a whole token of the test's name: `io` is not in `test_radio.py`.
    return any(
        s and re.search(r"(?<![a-z0-9])%s(?![a-z0-9])" % re.escape(s), name) is not None
        for s in stems
    )


MOVE_MAX_COMMITS = 60
MOVE_MAX_ROUNDS = 3
MOVE_MIN_LINES = 3
# A moved line is code, not scaffolding: a bare brace or a very short line is in every file.
MOVE_MIN_LINE_LEN = 6


def _meaningful(line):
    text = line.strip()
    return text if len(text) >= MOVE_MIN_LINE_LEN and any(c.isalnum() for c in text) else ""


def _diff_lines(text):
    """({path: removed lines}, {path: added lines}) of a `git show -U0` text, lines stripped and the trivial ones dropped.

    The `---`/`+++` file headers are read only between a `diff --git` line and its first `@@` hunk: inside a hunk a removed `-- comment` (SQL, Lua, Haskell) is the line `--- comment`, and read as a header it renamed the file every later removed line was filed under (review 4bcec972.1).
    """
    removed: dict[str, list[str]] = {}
    added: dict[str, list[str]] = {}
    old = new = ""
    in_hunk = False
    for line in text.splitlines():
        if line.startswith("diff --git "):
            in_hunk = False
        elif line.startswith("@@"):
            in_hunk = True
        elif not in_hunk and line.startswith("--- "):
            old = "" if line == "--- /dev/null" else line[4:].removeprefix("a/")
        elif not in_hunk and line.startswith("+++ "):
            new = "" if line == "+++ /dev/null" else line[4:].removeprefix("b/")
        elif in_hunk and line[:1] in ("-", "+"):
            side, path = (removed, old) if line[0] == "-" else (added, new)
            kept = _meaningful(line[1:]) if path else ""
            if kept:
                side.setdefault(path, []).append(kept)
    return removed, added


def _literal_pathspecs(paths):
    """`paths` as git pathspecs that match only themselves: a bare pathspec is a glob, so a file named `[id].tsx` also matched `i.tsx` and `d.tsx`, whose commits were read as its own (review ab7e9e28.2)."""
    return [":(literal)%s" % path for path in sorted(paths)]


def move_search_note(repo, base, fix, anchored, successors=()):
    """A refusal sentence when `moved_successors` could not read every commit of `base..fix` that touches the anchored file or a successor it found (it takes the newest MOVE_MAX_COMMITS of them), else "" (review 4bcec972.2: a move older than that was never seen and nothing said so; review ab7e9e28.1: from round 2 on the search reads the successors' commits too, so they are counted too)."""
    rc, out = git(
        repo,
        "rev-list",
        "--count",
        "--no-merges",
        "%s..%s" % (base, fix),
        "--",
        *_literal_pathspecs({anchored, *successors}),
    )
    if rc != 0 or not out.strip().isdigit():
        # An uncounted range may be longer than the search reads: say so instead of reading as complete (review 21ac17b2.1).
        return (
            " (the move search could not count the commits in %s..%s, so it may have read only part of them)"
            % (
                base[:12],
                fix[:12],
            )
        )
    total = int(out.strip())
    if total <= MOVE_MAX_COMMITS:
        return ""
    return (
        " (the move search read only the newest %d of the %d commits in %s..%s that touch the file)"
        % (
            MOVE_MAX_COMMITS,
            total,
            base[:12],
            fix[:12],
        )
    )


def moved_successors(repo, anchored, base, fix):
    """The files that received code the anchored file lost in `base..fix`: a file is a successor when at least MOVE_MIN_LINES of its added lines, and at least half of them, are lines the same commit removed from the anchored file (or from an earlier successor).

    `git log --follow` sees a whole-file rename only, and `-C` a copy of at least half a file: neither sees a function extracted into a neighbour (0477d0c75 moved 246 lines of config.ts into config-reconcile.ts, which git reads as a 32% copy). The anchored file is never its own successor.

    Only a commit that touches a source can move lines out of it, so the log is limited to the sources: the MOVE_MAX_COMMITS cap then counts those commits, not every commit of a long range (bf0bded8.2: the onprem/ -> lab/ move sat beyond the newest 60 of 207 commits, and the fix in lab/testca.py was refused).

    A move spread across commits (the code copied into its new home by one commit, the original removed by a later one, or the reverse) matches in no single commit, and the copying commit need not touch a source at all. After the per-commit rounds, one pass over the range's net diff (`git diff --no-renames base fix`) applies the same rule to the lines the sources lost overall and the lines each other file gained overall (#ee9de1f9).
    """
    sources = {anchored}
    found: set[str] = set()

    def receivers(removed, added):
        lost = collections.Counter(line for src in sources for line in removed.get(src, ()))
        if not lost:
            return set()
        out = set()
        for path, lines in added.items():
            if path in sources or path in found:
                continue
            pool = lost.copy()
            hits = 0
            for line in lines:
                if pool[line] > 0:
                    pool[line] -= 1
                    hits += 1
            if hits >= MOVE_MIN_LINES and hits * 2 >= len(lines):
                out.add(path)
        return out

    for _ in range(MOVE_MAX_ROUNDS):
        rc, out = git(
            repo,
            "log",
            "--format=%H",
            "--no-merges",
            "-n",
            str(MOVE_MAX_COMMITS),
            "%s..%s" % (base, fix),
            "--",
            *_literal_pathspecs(sources),
        )
        grew = False
        for sha in out.split() if rc == 0 else []:
            rc2, text = git(repo, "show", "--format=", "-U0", "--no-color", "--no-ext-diff", sha)
            if rc2 != 0:
                continue
            new = receivers(*_diff_lines(text))
            if new:
                found |= new
                grew = True
        if not grew:
            break
        sources = {anchored, *found}
    sources = {anchored, *found}
    rc, text = git(
        repo, "diff", "--no-renames", "-U0", "--no-color", "--no-ext-diff", base, fix, "--"
    )
    if rc == 0:
        found |= receivers(*_diff_lines(text))
    return found


CLAIM_IDENT_RE = re.compile(
    r"\b(?:[A-Za-z0-9_.-]+\.(?:tsx?|jsx?|py|go|sh|json|md)|[A-Za-z_][A-Za-z0-9_]*(?:[a-z0-9][A-Z]|_)[A-Za-z0-9_]*)\b"
)


def claim_identifiers(claim):
    """The names a claim is about: identifiers carrying a case change or an underscore (`followByPolls`, `PROXY_LOST_BUDGET_MS`) and file names, at least 6 characters. A plain word names nothing."""
    return {m.group(0) for m in CLAIM_IDENT_RE.finditer(claim or "") if len(m.group(0)) >= 6}


def claim_exercised_by_test(repo, fix, test_path, claim):
    """Whether the lines the fix ADDED to `test_path` name something the claim is about, by whole token: the test is related by what it tests, not by its file name. A commit whose test mentions none of the claim's names answers nothing."""
    names = claim_identifiers(claim)
    if not names:
        return False
    rc, text = git(
        repo, "show", "--format=", "-U0", "--no-color", "--no-ext-diff", fix, "--", test_path
    )
    if rc != 0:
        return False
    body = "\n".join(
        line[1:]
        for line in text.splitlines()
        if line.startswith("+") and not line.startswith("+++")
    )
    return any(
        re.search(r"(?<![A-Za-z0-9_])%s(?![A-Za-z0-9_])" % re.escape(n), body) for n in names
    )


CLAIM_QUOTED_RE = re.compile(r"`([A-Za-z_$][A-Za-z0-9_$.]*)(?:\(\))?`")
_IDENT_SHAPE_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")
# The keyword and the name sit on ONE line (`[ \t]`, never `\s`): a keyword ending one line must not pair with an identifier opening the next (review e386cc46.3).
# A definition of NAME across the languages here: a TS/JS function, class, interface, type, enum or binding; a Python def or class; a Go func (method receiver allowed), type, var or const; a shell function; a module-level assignment at column 0 (a Python constant).
_DEFINITION_RE = (
    r"(?m)(?:\b(?:function\*?|class|interface|type|enum|const|let|var|def|func)[ \t]+(?:\([^)]*\)[ \t]*)?%(n)s(?![A-Za-z0-9_$])"
    r"|^\s*%(n)s\s*\(\)\s*\{"
    r"|^%(n)s\s*(?::[^=\n]*)?=(?!=))"
)


def claim_symbols(claim):
    """The symbols a claim names: its compound identifiers (`claim_identifiers`, file names dropped) and any identifier-shaped backtick-quoted name of at least 4 characters (`touch()`, `opts.retry` read as `retry`), which the bare rule would read as a plain word."""
    names = {n for n in claim_identifiers(claim) if _IDENT_SHAPE_RE.match(n)}
    for quoted in CLAIM_QUOTED_RE.findall(claim or ""):
        last = quoted.rsplit(".", 1)[-1]
        if len(last) >= 4 and _IDENT_SHAPE_RE.match(last):
            names.add(last)
    return names


def defines_claimed_symbol(repo, fix, touched, claim, anchored, reviewed):
    """Whether a non-test file the fix touched DEFINES, in the fix's tree, a symbol the claim names that the anchored file uses (#eff552fc: the claim names `previewTouchOption`, the finding is anchored on its caller renet-execution.ts, and the fix changed its defining module touch.ts).

    The anchored file must name the symbol (at the reviewed commit or at the fix), so the definition is of something the anchor calls; a module that only calls the symbol is no definition. The defining file must also be the anchor's own dependency: an import-like line of the anchored file names it (`_import_lines_name`), or it sits in the anchored file's directory (a Go package or a sourced shell file needs no import). A same-named definition in an unrelated file the fix happened to touch answers nothing (review e386cc46.1). The caller pairs this with a `--test` the fix touched."""
    names = claim_symbols(claim)
    if not names:
        return False
    # Only a successful read counts: the stderr of a failed `git show` (the anchored file absent at that commit) names paths and is no source text (review e386cc46.2).
    reads = [git(repo, "show", "%s:%s" % (at, anchored)) for at in (reviewed, fix)]
    anchor_text = "\n".join(text for rc, text in reads if rc == 0)
    names = {
        n
        for n in names
        if re.search(r"(?<![A-Za-z0-9_$])%s(?![A-Za-z0-9_$])" % re.escape(n), anchor_text)
    }
    if not names:
        return False
    anchor_dir = pathlib.PurePosixPath(anchored).parent
    anchor_lines = anchor_text.splitlines()
    for path in touched:
        if path == anchored or is_test_path(path):
            continue
        if pathlib.PurePosixPath(path).parent != anchor_dir and not _import_lines_name(
            anchor_lines, anchored, path
        ):
            continue
        rc, text = git(repo, "show", "%s:%s" % (fix, path))
        if rc != 0:
            continue
        if any(re.search(_DEFINITION_RE % {"n": re.escape(n)}, text) for n in names):
            return True
    return False


_IMPORT_LINE_RE = re.compile(
    r"\b(?:import|require|from|importlib|load_module|patch|mock)\b", re.IGNORECASE
)


def _norm_text(text):
    """Lowercased, with `-` read as `_`, so `cli-root-yes` and `cli_root_yes` compare equal."""
    return text.lower().replace("-", "_")


def references_anchored_file(repo, fix, test_path, anchored):
    """Whether the content of `test_path` at `fix` names the anchored file: its repo-relative path or its basename as a whole token, or its stem (a leading numeric prefix such as `0090_` dropped) when that is at least 4 characters and compound (carries an underscore once `-` is read as `_`).
    A test whose file name carries none of the stem (`cli-root-yes.test.ts` for `index.ts`, `partner-customer-optional-org-migration.test.ts` for `0090_partner_customer_optional_org.sql`) still counts when its content names the file by one of those forms (`index.ts` as a token, the compound stem); an import written without the extension (`from './index'`) is answered by `imports_anchored_module` on the lines the fix added, not here. Only an explicit `--test` the fix touches reaches this: a test that names nothing of the anchored file never closes the finding. A file git cannot read at `fix` answers False."""
    rc, text = git(repo, "show", "%s:%s" % (fix, test_path))
    if rc != 0:
        return False
    body = _norm_text(text)
    anchored_n = _norm_text(anchored)
    base = pathlib.PurePosixPath(anchored_n)
    needles = {anchored_n, base.name}
    for stem in (base.stem, _NUMERIC_PREFIX_RE.sub("", base.stem)):
        # A single-token stem (`index`, `onboarding`) turns up in unrelated tests as an identifier or a comment, so only a compound stem names the file on its own.
        if len(stem) >= 4 and "_" in stem:
            needles.add(stem)
    return any(
        re.search(r"(?<![a-z0-9])%s(?![a-z0-9])" % re.escape(n), body) is not None
        for n in needles
        if n
    )


def imports_module_in_file(repo, fix, test_path, target):
    """Whether any import-like line of `test_path` as it stands at `fix` imports `target` (`import { callTool } from '../call.js'` for `src/mcp-host/call.ts`), by the same token rule as `imports_anchored_module`.

    Read over the whole file, not the fix's added lines, and asked only of a file the anchored code MOVED to (#ee9de1f9): a test that already imported the moved module before the fix extended it tests that module, though its name carries nothing of the old path. A file git cannot read at `fix` answers False."""
    rc, text = git(repo, "show", "%s:%s" % (fix, test_path))
    if rc != 0:
        return False
    return _import_lines_name(text.splitlines(), test_path, target)


def _import_lines_name(lines, test_path, anchored):
    """Whether one of `lines` (source lines, no diff prefix) is import-like and carries a token naming `anchored` (`_token_names_anchored`)."""
    stem = pathlib.PurePosixPath(anchored).stem.lower()
    if not stem:
        return False
    variants = {stem, stem.replace("-", "_"), stem.replace("_", "-")}
    parent = pathlib.PurePosixPath(anchored).parent.name.lower()
    parents = {parent, parent.replace("-", "_"), parent.replace("_", "-")} if parent else set()
    anchored_low = anchored.lower()
    anchored_bare = str(pathlib.PurePosixPath(anchored_low).with_suffix(""))
    test_dir = pathlib.PurePosixPath(test_path.lower()).parent
    for line in lines:
        if not _IMPORT_LINE_RE.search(line):
            continue
        body = line.lower()
        for token in re.findall(r"[a-z0-9_.@~/-]+", body):
            if _token_names_anchored(
                token,
                variants,
                parents,
                test_dir,
                anchored_low,
                anchored_bare,
                _bare_token_is_module(body, token),
            ):
                return True
    return False


def imports_anchored_module(repo, fix, test_path, anchored):
    """Whether the lines the fix ADDED to `test_path` import or patch the anchored module by name (`from x.onboarding import ...`, `import {a} from './blob-storage.service'`), so a test whose file name does not carry the stem (`blob-list.test.ts` for `blob-storage.service.ts`) still counts as the anchored file's test (#d8f3ba65). Only import-like lines count: a bare mention of a common stem in an unrelated test answers nothing."""
    if not pathlib.PurePosixPath(anchored).stem:
        return False
    rc, text = git(
        repo, "show", "--format=", "-U0", "--no-color", "--no-ext-diff", fix, "--", test_path
    )
    if rc != 0:
        return False
    added = [
        line[1:]
        for line in text.splitlines()
        if line.startswith("+") and not line.startswith("+++")
    ]
    return _import_lines_name(added, test_path, anchored)


_MODULE_SUFFIXES = {"ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "go", "rs"}


def _bare_token_is_module(body, token):
    """Whether a bare word (no `/` or `.`) sits where a module name does: inside quotes (`'index'`, `"index"`), or right after `from`/`import` on a line with no `from '<path>'` clause (`from index import x`, even with a quoted trailing comment). `import { index } from '../other/thing'` carries the identifier `index`, which names no module (review a27ac34b.1)."""
    if "/" in token or "." in token:
        return True
    esc = re.escape(token)
    if re.search(r"""['"`]%s['"`]""" % esc, body):
        return True
    return not re.search(r"""\bfrom\s*['"`]""", body) and bool(
        re.search(r"\b(?:from|import)\s+%s\b" % esc, body)
    )


def _token_names_anchored(
    token, variants, parents, test_dir, anchored, anchored_bare, bare_ok=True
):
    """One import-line token against the anchored file: a relative path is resolved from the test's directory and must equal the anchored path, and any other path or dotted module must carry the anchored stem with the anchored parent directory just before it (or be the bare stem), so `../other/index` is no match for `src/foo/index.ts` (review fc93df02.1)."""
    if token.startswith(".") and "/" in token:
        resolved = posixpath.normpath(str(test_dir / token))
        head, _, tail = resolved.rpartition(".")
        if tail in _MODULE_SUFFIXES:
            resolved = head
        return resolved in (anchored, anchored_bare)
    if not bare_ok:
        return False
    parts = [p for p in re.split(r"[/.]", token) if p]
    if len(parts) > 1 and parts[-1] in _MODULE_SUFFIXES:
        parts = parts[:-1]
    for v in variants:
        vparts = [p for p in re.split(r"[/.]", v) if p]
        for i in range(len(parts) - len(vparts) + 1):
            if parts[i : i + len(vparts)] == vparts and (
                i == 0 or not parents or parts[i - 1] in parents
            ):
                return True
    return False


def strip_repo_label(root, branch, finding_id):
    """The bare finding id of `finding_id`, which may be spelled `<repo label>:<id>` (`private/account:90df995f.1`), as a submodule's commit is named elsewhere.

    The label must be the repository of the record holding the finding: a record of another repository refuses, naming the label it carries. A bare id is returned unchanged.
    """
    label, sep, bare = finding_id.rpartition(":")
    if not sep or not label or not bare:
        return finding_id
    try:
        _path, review, _f = find_finding(root, branch, bare)
    except ValueError:
        raise ValueError(
            "finding %s matches no review record in %s" % (finding_id, branch_dir(root, branch))
        ) from None
    if review.repo != label:
        raise ValueError(
            "finding %s belongs to the record of %s, not %s" % (bare, review.repo, label)
        )
    return bare


def mark_target(root, branch, finding_id):
    """(root, branch) of the record a mark of `finding_id` writes: the landing tree and its branch when the reviewed commit belongs to the landing branch, else (`root`, `branch`).

    A COMMIT OF THE LANDING BRANCH IS THAT BRANCH'S, WHEREVER THE MARK IS TYPED (worklist #edb41f10, measured 2026-11-21). From the main checkout (1121-1), `--review-mark ... c1237c39.1 fixed 47ce53c34` marked the duplicate record in agent/reviews/1121-1/ while the record the PR merges on, the 1104-1 review record c1237c39...md, kept 4 open findings. With a landing record and `branch` not the record's own, a finding the landing tree's `agent/reviews/<landing branch>/` holds, whose reviewed commit is an ancestor of the landing tree's HEAD in its repository (a submodule's too), is marked there, and the change rides the landing branch's next commit. With no record, on the landing branch itself, or for a commit only the development branch holds, nothing moves.
    """
    policy = _policy()
    if policy is None or not branch:
        return root, branch
    try:
        record = policy.landing_record(str(root))
    except Exception as exc:
        sys.stderr.write(
            "wl_review: the landing record could not be read (%s: %s); the mark is written in %s\n"
            % (type(exc).__name__, str(exc)[:160], root)
        )
        return root, branch
    if record is None or record["branch"] == branch:
        return root, branch
    landing = pathlib.Path(record["path"])
    if landing.resolve() == pathlib.Path(root).resolve():
        return root, branch
    try:
        _path, review, _f = find_finding(landing, record["branch"], finding_id)
    except ValueError:
        return root, branch
    repo = repo_from_label(landing, review.repo)
    if git(repo, "merge-base", "--is-ancestor", review.sha, "HEAD")[0] != 0:
        return root, branch
    return landing, record["branch"]


def mark(root, branch, finding_id, kind, args, me, items=None, now=None, asked_ok=None):
    """Close one finding. Returns the path written; raises ValueError naming the failed check.

    `items` is {item_id: (state, text, triage_verdict)} from the worklist fold and `asked_ok(text)` is True when an `ASKED:<minute>Z` in `text` matches an AskUserQuestion answer in the lead transcript (worklist._review_cli builds it from wl_checks._asked_in_transcript); both are needed only for `waived`. `deferred` is refused with the plan-and-fix order (agent/plans/PLAN-deferred-findings-block-merge.md D1, D5).
    """
    path, review, finding = find_finding(root, branch, finding_id)
    repo = repo_from_label(root, review.repo)
    stamp = "%s %s" % (me[:8], now_iso(now))
    if kind == "fixed":
        args = list(args)
        test_path = ""
        if "--test" in args:
            i = args.index("--test")
            if i + 1 >= len(args):
                raise ValueError("--test takes the path of the test the fix touches")
            # `path::name` names a test inside the file: the path part is what the fix touched, and its padding (`path :: name`) is not part of the path.
            test_path = args[i + 1].split("::", 1)[0].strip()
            del args[i : i + 2]
        if len(args) != 1:
            raise ValueError("fixed takes exactly one sha (and optionally --test <path>)")
        # `commit:<sha>` is the --tick evidence form, and a session closing a finding with the sha it just ticked reaches for it (2026-11-12): the prefix names the same commit.
        args[0] = args[0].removeprefix("commit:")
        fix = git_out(repo, "rev-parse", "-q", "--verify", "%s^{commit}" % args[0])
        if not fix:
            raise ValueError("%s does not resolve to a commit in %s" % (args[0], review.repo))
        if fix == review.sha:
            raise ValueError("the fix cannot be the reviewed commit itself")
        if git(repo, "merge-base", "--is-ancestor", fix, "HEAD")[0] != 0:
            raise ValueError("%s is not on this branch (not an ancestor of HEAD)" % fix[:12])
        if git(repo, "merge-base", "--is-ancestor", review.sha, fix)[0] != 0:
            copies = branch_copies(repo, review.sha, review.patch_id)
            if not copies:
                raise ValueError(
                    "%s, so no fix descends from it; close the finding with `not-a-bug`, which records that verdict itself"
                    % absent_verdict(repo, review)
                )
            if not any(git(repo, "merge-base", "--is-ancestor", c, fix)[0] == 0 for c in copies):
                raise ValueError(
                    "%s does not descend from the reviewed commit %s nor from its copy on this branch (%s)"
                    % (fix[:12], review.sha8, ", ".join(c[:12] for c in copies))
                )
        touched = git_out(
            repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "--find-renames", fix
        ).splitlines()
        renamed = git_out(
            repo,
            "log",
            "--format=",
            "--name-only",
            "--follow",
            "%s..%s" % (review.sha, fix),
            "--",
            finding.file,
        )
        # A plan closed by `check_plan_folders.py --move` leaves a `Moved-To:` stub at the old path, which `--follow` cannot see through: the fix lands in the moved file.
        # Read from the fix commit's tree, not the working tree: a stub deleted by a later commit must not unmark the fix.
        # A stub the fix tree does not hold (retired flat-layout stub, or never committed there) is recovered from the slug alone, as every other stub reader does.
        stub_rc, stub_text = git(repo, "show", "%s:%s" % (fix, finding.file))
        moved = (
            wl_store.stub_target_of_text(stub_text)
            if stub_rc == 0
            else wl_store.plan_stub_target(str(pathlib.Path(repo) / finding.file))
        )
        if test_path and test_path not in touched:
            # A submodule fix lists its paths relative to the submodule, so a path named from the console root (private/account/tests/...) is read without that prefix.
            superproject = git_out(repo, "rev-parse", "--show-superproject-working-tree").strip()
            if superproject:
                prefix = (
                    os.path.relpath(os.path.realpath(repo), os.path.realpath(superproject)) + "/"
                )
                test_path = test_path.removeprefix(prefix)
        if test_path and test_path not in touched:
            raise ValueError("%s does not touch the named test %s" % (fix[:12], test_path))
        if test_path and not (
            is_test_path(test_path) or is_selftest_host(repo, review.sha, test_path)
        ):
            raise ValueError("%s is not a test path" % test_path)
        test_claim = bool(TEST_CLAIM_RE.search(finding.claim))
        followed = (
            finding.file in touched
            or bool(set(renamed.splitlines()) & set(touched))
            or bool(moved and moved in touched)
            # A "no test for this change" finding is closed by a test elsewhere: the fix may touch a test file instead of the anchored one, named by --test or found among the paths the fix touches.
            or bool(test_path and related_test(test_path, finding.file))
            # A test named by --test whose added lines import the anchored module tests it whatever its file is called (#d8f3ba65).
            or bool(test_path and imports_anchored_module(repo, fix, test_path, finding.file))
            # A test named by --test whose content names the anchored file's path, basename or stem reads the file it covers, whatever its own file is called (#7b73e110).
            or bool(test_path and references_anchored_file(repo, fix, test_path, finding.file))
            or (
                test_claim
                and any(is_test_path(t) and related_test(t, finding.file) for t in touched)
            )
            # A test named by --test is related by what it tests when the lines the fix added to it name something the claim is about.
            or bool(
                test_path
                and test_claim
                and claim_exercised_by_test(repo, fix, test_path, finding.claim)
            )
            # A fix of the module that DEFINES a symbol the claim names, anchored on its caller, with a named test the fix touched (#eff552fc).
            or bool(
                test_path
                and defines_claimed_symbol(
                    repo, fix, touched, finding.claim, finding.file, review.sha
                )
            )
        )
        if not followed:
            # The anchored code may have moved between the reviewed commit and the fix: a fix of the file that received it, or of that file's test, is a fix of the anchor.
            moved_to = moved_successors(repo, finding.file, review.sha, fix)
            followed = (
                bool(moved_to & set(touched))
                or (
                    (bool(test_path) or test_claim)
                    and any(
                        related_test(t, m)
                        for m in moved_to
                        for t in (
                            [test_path] if test_path else [x for x in touched if is_test_path(x)]
                        )
                    )
                )
                # A test named by --test that imports or names a file the code moved to tests the moved code, whatever its own name (#ee9de1f9: relocate.test.ts imports '../call.js', the new home of workers/mcp/src/call.ts).
                or bool(
                    test_path
                    and any(
                        imports_module_in_file(repo, fix, test_path, m)
                        or references_anchored_file(repo, fix, test_path, m)
                        for m in sorted(moved_to)
                    )
                )
            )
        if not followed:
            raise ValueError(
                "%s does not touch %s, nor a file its code moved to, nor a test whose name carries `%s`%s%s"
                % (
                    fix[:12],
                    finding.file,
                    _norm_stem(finding.file),
                    move_search_note(repo, review.sha, fix, finding.file, moved_to),
                    "" if test_path else TEST_OPTION_HINT,
                )
            )
        resolution = "fixed %s | %s" % (fix, stamp)
    elif kind == "not-a-bug" and not branch_copies(repo, review.sha, review.patch_id):
        # The reviewed work was dropped from the branch, so the finding names code the branch does not carry: the tool states that verdict itself, and any evidence given rides after it (finding #48c72397).
        given = normalise_claim(" ".join(args), 200).replace("|", "/")
        verdict = absent_verdict(repo, review) + (" -- %s" % given if given else "")
        resolution = "not-a-bug | %s | %s" % (
            normalise_claim(verdict, 400).replace("|", "/"),
            stamp,
        )
    elif kind == "not-a-bug":
        evidence = normalise_claim(" ".join(args), 400).replace("|", "/")
        if len(evidence) < 20:
            raise ValueError("not-a-bug needs at least 20 characters of evidence")
        if not _citation_ok(repo, evidence, root):
            raise ValueError(
                "not-a-bug evidence must cite a path:line that exists or a sha on this branch"
            )
        resolution = "not-a-bug | %s | %s" % (evidence, stamp)
    elif kind == "deferred":
        raise ValueError(deferral_refusal(finding))
    elif kind == "waived":
        resolution = "%s | %s" % (_waive(finding_id, args, items, asked_ok), stamp)
    else:
        raise ValueError("the resolution is fixed, not-a-bug or waived, not %r" % kind)
    finding.resolution = resolution
    with _mark_lock(review.sha):
        current, err = read_review(path)
        if current is None:
            raise ValueError("%s became malformed (%s)" % (path, err))
        for f in current.findings:
            if f.id == finding_id:
                f.resolution = resolution
        write_atomic(path, render(current))
    return path


@contextlib.contextmanager
def _mark_lock(sha):
    import fcntl

    with open(state_dir() / "locks" / ("%s.mark" % sha), "a+", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


TRAILER = re.compile(r"(?m)^PR-TASK:[ \t]*([0-9a-f]{6,32})[ \t]*$")


def _new_ledger_shas(root, path):
    """The shas the ledger names now and did not name at HEAD: the commits a `--review-commit` of it records."""
    rel = str(pathlib.Path(path).relative_to(root))
    rc, committed = git(root, "show", "HEAD:%s" % rel)
    before = {r.sha for r in parse_ledger(committed)[0]} if rc == 0 else set()
    return {r.sha for r in read_ledger(path)[0]} - before


RECEIPT_REL = pathlib.Path(".ci") / "cache" / "prepush-receipt.json"
QUICK_CLONE_REL = pathlib.Path("scripts") / "ci-runner" / "quick-clone.ts"
#: quick-clone.ts and run.ts exit with this when `--advance-only` finds no record-only step to take.
ADVANCE_REFUSED_EXIT = 4
#: The advance prepares the kept clone and runs only the touched records' readers; an hour is far past any such run.
ADVANCE_TIMEOUT_S = 3600


def _vouched_tree(receipt):
    """The tree a receipt vouches for: its own `headTree`, moved along its `advances` (quick-clone.ts vouchedTree)."""
    steps = receipt.get("advances") or []
    if steps and isinstance(steps, list) and isinstance(steps[-1], dict):
        return str(steps[-1].get("to") or "")
    return str(receipt.get("headTree") or "")


CARRIED_REDS_REL = pathlib.Path(".ci") / "config" / "carried-reds.json"
# The push guard's bars (block_unverified_push.REASON_MIN, STAR_REASON_MIN): an entry whose reason is shorter carries nothing.
CARRIED_REASON_MIN, CARRIED_STAR_REASON_MIN = 80, 160
# block_unverified_push.STAR_ASKED_RE: a `"*"` entry carries only when its reason names an operator ruling (operator ruling 2026-11-29). `[0-9]`, never `\d`, which in Python matches every Unicode digit and so carried a ruling the ASCII-only TypeScript twins refused (review ba5e3593.1). The SHAPE only: this reader judges a committed file and proves no minute; the push guard proves each ruling minute origin does not carry yet against the transcript of the session that pushes it (block_unverified_push.unproven_star_rulings, review d9aed0b5.1).
CARRIED_STAR_ASKED_RE = re.compile(r"ASKED:[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z")


def _carry_pattern_re(glob):
    """A carried finding-key pattern as an anchored regex, the twin of block_unverified_push.carry_pattern_re: `*` matches any run of characters, every other character (`?` and `[` included) is literal."""
    return re.compile(
        "^%s$" % "".join(".*" if ch == "*" else re.escape(ch) for ch in glob), re.DOTALL
    )


#: Receipt verdicts of a gate that did not run here; the guard does not read a carry of one as stale (block_unverified_push.NOT_RUN_VERDICTS).
CARRIED_NOT_RUN_VERDICTS = ("deferred", "ciOnly", "blocked")


def carried_only(doc, carried_doc, today=None):
    """Whether receipt `doc` is red only on gates carried-reds.json (`carried_doc`, parsed) carries, the way the push guard reads it (block_unverified_push.carried_verdict) and ci:quick's follow pass does (quick-clone.ts carriedOnly, the twin judged by the same rules): something failed and every failed gate is carried whole (`*`, for a gate that recorded no key list), or each string finding key the receipt recorded for it is named by a keyed entry or matched by a live pattern (only `*` is special), by an entry whose reason clears the guard's bar (for `*`, 160 characters and an operator ruling `ASKED:<YYYY-MM-DDTHH:MM>Z`).

    It refuses wherever the guard refuses: a schema error (no `version: 2`, an entry with no gate, an empty key list, a pattern with no `expires` or one matching every key, one gate carried both by `*` and by keys), a keyed or `*` carry of a gate that is neither red nor recorded as not run, a red with no recorded key under a keyed or pattern carry, a key nothing covers.
    A carried key the run did not report, and a gate carried only by patterns that is not red, only warn at the guard and do not refuse here (#68452957, R3). It is STRICTER than the guard in one place: every pattern entry's own `expires` refuses once past, under the reason bar too and beside a later entry for the same glob, which the guard skips or merges away; an extra refusal only costs a follow. Pure given `today` (`YYYY-MM-DD`); with none it reads the UTC day."""
    import datetime as _dt

    failed = doc.get("failed") if isinstance(doc, dict) else None
    # A `failed` that is not a list of gate names is a malformed receipt, which the guard refuses whole (block_unverified_push.py: `failed` must be all strings); dropping the odd item would let the carried gates vouch a tree whose red gate nothing covers (review 256ccc52.2).
    if not isinstance(failed, list) or not all(isinstance(g, str) for g in failed):
        return False
    # A gate that could not run here (`blocked`) is admitted by the guard as it is, so it does not decide this either.
    if not failed:
        return False
    day = today or _dt.datetime.now(_dt.UTC).strftime("%Y-%m-%d")
    if not isinstance(carried_doc, dict) or carried_doc.get("version") != 2:
        return False
    entries = carried_doc.get("carried")
    if not isinstance(entries, list):
        return False
    keyed: dict[str, set[str]] = {}
    star: set[str] = set()
    patterns: dict[str, list[str]] = {}
    shapes: dict[str, str] = {}
    for e in entries:
        gate = e.get("gate") if isinstance(e, dict) else None
        if not isinstance(gate, str) or not gate:
            return False
        raw_reason = e.get("reason")
        reason = raw_reason if isinstance(raw_reason, str) else ""
        findings = e.get("findings")
        pats = e.get("patterns")
        if pats is not None:
            if findings is not None or not isinstance(pats, list) or not pats:
                return False
            if any(not isinstance(p, str) or not p or set(p) == {"*"} for p in pats):
                return False  # an empty or match-all pattern is a schema error at the guard
            expires = e.get("expires")
            if not isinstance(expires, str) or not re.match(r"^\d{4}-\d{2}-\d{2}$", expires):
                return False  # a pattern with no expiry is a schema error at the guard
            if expires < day:
                return False  # past its expiry, before the reason bar: the strict side
            shape = "keys"
        elif findings == "*":
            shape = "*"
        elif (
            isinstance(findings, list)
            and findings
            and all(isinstance(k, str) and k for k in findings)
        ):
            shape = "keys"
        else:
            return False
        if shapes.setdefault(gate, shape) != shape:
            return False
        if len(reason) < (CARRIED_STAR_REASON_MIN if shape == "*" else CARRIED_REASON_MIN):
            continue
        if shape == "*" and not CARRIED_STAR_ASKED_RE.search(reason):
            continue  # a whole-gate carry with no operator ruling carries nothing
        if pats is not None:
            patterns.setdefault(gate, []).extend(pats)
        elif shape == "*":
            star.add(gate)
        else:
            keyed.setdefault(gate, set()).update(findings)
    recorded = doc.get("findings") if isinstance(doc.get("findings"), dict) else {}
    gates = doc.get("gates") if isinstance(doc.get("gates"), dict) else {}
    not_run = {
        g
        for g, v in gates.items()
        if isinstance(v, dict) and v.get("verdict") in CARRIED_NOT_RUN_VERDICTS
    }
    if any(gate not in failed and gate not in not_run for gate in set(keyed) | star):
        return (
            False  # a keyed or `*` carried gate that is not red is stale, and the guard refuses it
        )
    for gate in failed:
        raw = recorded.get(gate)
        if gate in star:
            if isinstance(raw, list):
                return False  # the guard refuses `*` for a gate that records keys
            continue
        if gate not in keyed and gate not in patterns:
            return False
        keys = [k for k in raw if isinstance(k, str)] if isinstance(raw, list) else []
        if not keys:
            return False  # a red naming no finding is not covered by a keyed or pattern carry
        named = keyed.get(gate, set())
        res = [_carry_pattern_re(p) for p in patterns.get(gate, [])]
        if not all(k in named or any(r.match(k) for r in res) for k in keys):
            return False
    return True


def green_receipt_tree(root):
    """The tree the checkout's latest receipt vouches for when it is a whole run that is green, or red only on carried gates (`carried_only`, judged against HEAD's carried-reds.json, as the push guard judges it), else None."""
    try:
        doc = json.loads((pathlib.Path(root) / RECEIPT_REL).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_review.green_receipt_tree", exc, RECEIPT_REL)
        return None
    if not isinstance(doc, dict) or doc.get("whole") is not True:
        return None
    if doc.get("exitCode") != 0 or doc.get("failed") not in ([], None):
        # HEAD's carried-reds.json, as the push guard reads it, never the working tree's.
        shown = git_out(root, "show", "HEAD:%s" % CARRIED_REDS_REL.as_posix())
        try:
            carried_doc = json.loads(shown) if shown else None
        except ValueError:
            return None
        if not carried_only(doc, carried_doc):
            return None
    return _vouched_tree(doc) or None


def advance_after_commit(root, spawn=subprocess.run):
    """After a `--review-commit` commit, carry a green whole receipt for the parent tree forward to HEAD with the records-only advance (agent/plans/PLAN-push-decoupling.md R3, D1.2). Returns the line to print.

    Starts nothing unless the latest receipt is whole, green and vouches for `HEAD~1^{tree}`: a red, narrowed or absent receipt has nothing true to carry, and one already at HEAD needs no step. The advance is `quick-clone.ts --advance-only`, which prepares the kept clone at HEAD, runs the touched records' readers and appends one `advances` step, and exits ADVANCE_REFUSED_EXIT, running no lane, when the commit is not record-only. A clone held by a running ci:quick is not waited for: that run's follow pass brings the receipt forward itself.
    """
    head_tree = git_out(root, "rev-parse", "HEAD^{tree}")
    parent_tree = git_out(root, "rev-parse", "HEAD~1^{tree}")
    if not head_tree or not parent_tree:
        return "receipt: HEAD or its parent has no readable tree, so nothing was advanced"
    vouched = green_receipt_tree(root)
    if vouched == head_tree:
        return "receipt: the green receipt already vouches for tree %s" % head_tree[:12]
    if vouched != parent_tree:
        return (
            "receipt: no green whole receipt vouches for the parent tree %s, so nothing was advanced"
            % (parent_tree[:12])
        )
    tsx = pathlib.Path(root) / "node_modules" / ".bin" / "tsx"
    cmd = [str(tsx), str(pathlib.Path(root) / QUICK_CLONE_REL), "--advance-only"]
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    try:
        res = spawn(
            cmd,
            cwd=str(root),
            env=env,
            capture_output=True,
            text=True,
            timeout=ADVANCE_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return "receipt: ADVANCE NOT STARTED: %s (%s)" % (" ".join(cmd), exc)
    lines = (res.stdout + res.stderr).splitlines()
    refused = [ln for ln in lines if ln.startswith("ci-runner: --advance-only")]
    tail = refused or [ln for ln in lines if ln.startswith("ci:quick:")]
    # A receipt red only on carried gates advances with exit 1 (the runner keeps a red run's exit honest), so success is the receipt now vouching for HEAD, green or carried-only.
    if res.returncode in (0, 1) and green_receipt_tree(root) == head_tree:
        return "receipt: ADVANCED from tree %s to tree %s with no whole run" % (
            parent_tree[:12],
            head_tree[:12],
        )
    why = tail[0] if refused else (tail[-1] if tail else "(no ci:quick line)")
    if res.returncode == ADVANCE_REFUSED_EXIT:
        return "receipt: ADVANCE REFUSED, the push guard will ask for npm run ci:quick: %s" % why
    return "receipt: ADVANCE FAILED (exit %d), the push guard will ask for npm run ci:quick: %s" % (
        res.returncode,
        why,
    )


def _drop_intent_marks(root, new, run):
    """`git rm --cached` of the intent-to-add `new` paths; the result, or None when `run` itself raised or `new` is empty."""
    if not new:
        return None
    try:
        return run(
            ["git", "-C", str(root), "rm", "-q", "--cached", "--", *new],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:
        return None


def commit_reviews(root, branch, run=subprocess.run, advance=advance_after_commit):
    """`git commit -F <msg> -- <paths>` for the branch's finished, uncommitted review records: `.md` files, the ledger and deleted `.md` files. Returns (rc, text).

    NO CONTENT IS STAGED IN THE SHARED INDEX (land queue entry 195, 2026-12-06). A `git add` before the commit left the records staged for the moment between the two calls, and a land batch that read the main checkout's index then refused with "refused: staged changes in <checkout>" and stopped with leases landed but unchecked. An untracked record is marked intent-to-add (`git add -N`): the index file does hold an entry for it until the commit, but `git diff --cached` does not report one, and the pathspec commit takes every path's content from the working tree, so the staged diff stays empty and the index changes only together with HEAD. A commit that fails, or a `run` that raises, drops the intent-to-add marks again.

    After a commit lands, `advance(root)` carries a green receipt for the parent tree forward to the new tree (`advance_after_commit`), so a records-only commit after a green ci:quick needs no hand re-run before the push; its line is appended to the text and never changes the rc, which is the commit's.
    """
    st = branch_state(root, branch, repos=())
    files = recordable(st)
    if not files:
        return 0, "no finished review file is waiting to be committed in %s" % st["dir"]
    found: set[str] = set()
    for p in files:
        if p.name == LEDGER_NAME:
            found |= _new_ledger_shas(root, p)
        else:
            found.add(p.stem)
    shas = sorted(found)
    trailer = ""
    for _p, r in sorted(st["reviews"], key=lambda pr: pr[1].reviewed_at, reverse=True):
        body = git_out(repo_from_label(root, r.repo), "show", "-s", "--format=%B", r.sha)
        m = TRAILER.search(body)
        if m:
            trailer = m.group(1)
            break
    msg = "chore(reviews): record reviews for %s\n" % " ".join(s[:8] for s in shas)
    if trailer:
        msg += "\nPR-TASK: %s\n" % trailer
    root_path = pathlib.Path(root)
    rels = [str(pathlib.Path(p).relative_to(root_path)) for p in files]
    fd, msg_path = tempfile.mkstemp(prefix="review-commit-", suffix=".txt")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(msg)
    try:
        listed = run(
            ["git", "-C", str(root), "ls-files", "-z", "--", *rels],
            capture_output=True,
            text=True,
            check=False,
        )
        if listed.returncode != 0:
            return listed.returncode, listed.stderr
        tracked = set(listed.stdout.split("\0"))
        new = [rel for rel in rels if rel not in tracked and (root_path / rel).exists()]
        if new:
            add = run(
                ["git", "-C", str(root), "add", "-N", "--", *new],
                capture_output=True,
                text=True,
                check=False,
            )
            if add.returncode != 0:
                return add.returncode, add.stderr
        try:
            done = run(
                ["git", "-C", str(root), "commit", "-q", "-F", msg_path, "--", *rels],
                capture_output=True,
                text=True,
                check=False,
            )
        except BaseException:
            _drop_intent_marks(root, new, run)
            raise
        if done.returncode != 0 and new:
            undo = _drop_intent_marks(root, new, run)
            if undo is not None and undo.returncode != 0:
                done.stderr = "%s\nthe intent-to-add marks of %s could not be dropped: %s" % (
                    done.stderr,
                    " ".join(new),
                    undo.stderr.strip(),
                )
        text = (done.stdout + done.stderr).strip() or "committed %d review file(s): %s" % (
            len(rels),
            " ".join(rels),
        )
        if done.returncode == 0 and advance is not None:
            text = "%s\n%s" % (text, advance(root))
        return done.returncode, text
    finally:
        with contextlib.suppress(OSError):
            os.unlink(msg_path)


# --------------------------------------------------------------------------- verbs behind worklist.py


VERB_USAGE = """usage:
  worklist.py --review-mark <me>                                       list the branch's open findings
  worklist.py --review-mark <me> <finding-id> fixed <sha> [--test <path>]  the fix: on the branch, after the reviewed commit, touching the file (or the named test, or a test file for a missing-test finding)
  worklist.py --review-mark <me> <finding-id> not-a-bug <evidence...>  >= 20 chars citing an existing path:line or a sha on the branch
  worklist.py --review-mark <me> <finding-id> waived #<item> ASKED:<YYYY-MM-DDTHH:MM>Z
                                                                       an operator-only triaged item naming the finding id, and the minute of the operator's AskUserQuestion answer
  worklist.py --review-commit <me>                                     commit the finished, unrecorded review files of the branch
  worklist.py --review-run <me> [<sha> [--repo <console|private/x>]]   list unreviewed commits, or review one now in the foreground
  worklist.py --prune-reviews <me> [--write]                           list (or, with --write, delete) agent/reviews/<branch>/ directories past retention
  worklist.py --drop-foreign-reviews <me> [--write]                    list (or, with --write, delete) the branch's review records of a repository that is neither the project nor a .gitmodules checkout
"""

# The archival gate owns the retention rule (`--prune-reviews` there, PLAN-per-commit-review section 9); this verb only runs it, so the rule has one home.
PRUNE_GATE = pathlib.Path(".ci") / "scripts" / "quality" / "check_agent_session_archival.py"


def prune_reviews(root, args):
    """(rc, text): the archival gate's `--prune-reviews [--write]`, run from `root`, its rc and its output passed through unchanged."""
    if any(a != "--write" for a in args):
        return 2, VERB_USAGE
    cmd = [sys.executable, str(pathlib.Path(root) / PRUNE_GATE), "--prune-reviews", *args]
    try:
        res = subprocess.run(
            cmd, capture_output=True, text=True, cwd=str(root), timeout=600, check=False
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, "refused: could not run %s (%s)" % (PRUNE_GATE, exc)
    return res.returncode, (res.stdout + res.stderr).rstrip("\n")


def registered_labels(root):
    """`console` plus every submodule path `.gitmodules` registers, checked out or not: the repositories this project's reviews may name.

    FAILS CLOSED: a `.gitmodules` that exists but yields no submodule path (unreadable, malformed, or a failing `git config`) raises ValueError. Falling back to `{"console"}` would make every submodule look foreign, and `drop_foreign_reviews --write` would then delete their records (review 166c8fe1.1). A tree with no `.gitmodules`, or one that lists no submodule (`git config --get-regexp` rc 1 with no output), has the console alone.
    """
    labels = {"console"}
    if not (pathlib.Path(root) / ".gitmodules").exists():
        return labels
    rc, out = git(root, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    for line in out.splitlines() if rc == 0 else []:
        parts = line.split(None, 1)
        if len(parts) == 2:
            labels.add(parts[1].strip())
    if len(labels) == 1 and not (rc == 1 and not out.strip()):
        raise ValueError(
            ".gitmodules exists but no submodule path could be read from it (git config rc=%d)" % rc
        )
    return labels


def is_registered(root, label):
    """Whether this project's reviews may name the repository `label`. A `.gitmodules` that cannot be read makes every one a member, so a push is never let through on a guess."""
    try:
        return label in registered_labels(root)
    except ValueError:
        return True


def drop_foreign_reviews(root, branch, write):
    """(rc, text): the review records of `branch` naming a repository outside the project, listed, or deleted with `write`.

    A repository that merely sits inside the tree (private/growth, a separate gitignored repo) is not the project's: the review hook once reviewed its commits into agent/reviews/, which filed the operator's private documents here (operator 2026-10-08, "Remove + fix the hook"). Only such records are touched; a record of the console or a submodule is never dropped, whatever its state.
    """
    d = branch_dir(root, branch)
    try:
        members = registered_labels(root)
    except ValueError as exc:
        return 1, "refused: %s; nothing was listed or deleted" % exc
    md = []
    for path in sorted(d.glob("*.md")) if d.is_dir() else []:
        review, _err = read_review(path)
        if review is not None and review.repo not in members:
            md.append((path, review.repo, review.sha))
    ledger = d / LEDGER_NAME
    kept, dropped = [], []
    if ledger.is_file():
        for line in ledger.read_text(encoding="utf-8").splitlines(True):
            back, errors = parse_ledger(line.rstrip("\n"))
            if not errors and len(back) == 1 and back[0].repo not in members:
                dropped.append((back[0].repo, back[0].sha))
            else:
                kept.append(line)
    rows = ["%s %s (%s)" % (path.name, repo, sha[:8]) for path, repo, sha in md]
    rows += ["%s line %s (%s)" % (LEDGER_NAME, repo, sha[:8]) for repo, sha in dropped]
    if not rows:
        return 0, "no review records of a foreign repository on %s" % branch
    head = "%d review record(s) of a repository outside the project (members: %s)" % (
        len(rows),
        ", ".join(sorted(members)),
    )
    if not write:
        return 0, "\n".join([head + "; pass --write to delete them:", *("  " + r for r in rows)])
    # The ledger goes first and each unlink is reported: a failure partway leaves records that the next run lists again (the ledger no longer names them), never a ledger that names records already gone with nothing said.
    failed = []
    try:
        if dropped:
            ledger.write_text("".join(kept), encoding="utf-8")
    except OSError as exc:
        return 1, "refused: could not rewrite %s (%s); nothing was deleted" % (LEDGER_NAME, exc)
    for path, _repo, _sha in md:
        try:
            path.unlink()
        except OSError as exc:
            failed.append("%s (%s)" % (path.name, exc))
    if failed:
        return 1, "\n".join(
            [head + "; PARTIAL, could not delete (run the verb again after fixing):"]
            + ["  " + f for f in failed]
        )
    return 0, "\n".join([head + "; deleted:", *("  " + r for r in rows)])


def verb(name, me, args, root, items_loader, branch=None, asked_ok=None):
    """(rc, text) for one worklist review verb. `items_loader()` returns {item_id: (state, text, triage_verdict)} from the worklist fold and `asked_ok(text)` checks an `ASKED:` minute against the lead transcript; both are used only by a waiver. A lease `root` acts on its main checkout (`records_root`), as `worklist.py`'s own root does."""
    root = records_root(root)
    if name == "--prune-reviews":
        return prune_reviews(root, args)
    branch = branch or current_branch(root)
    if name == "--drop-foreign-reviews":
        if any(a != "--write" for a in args):
            return 2, VERB_USAGE
        if not branch:
            # Listing finds nothing to list, as --review-mark's bare form does; only a --write is refused.
            if "--write" not in args:
                return 0, "no review records of a foreign repository (HEAD is on no branch)"
            return 1, "refused: HEAD is on no branch, so no review directory applies"
        return drop_foreign_reviews(root, branch, "--write" in args)
    if name == "--review-mark":
        if not args:
            if not branch:
                return 0, "open per-commit review findings: none (HEAD is on no branch)"
            st = branch_state(root, branch, repos=())
            rows = st["blocking"] + st["deferred"] + st["advisory"]
            if not rows:
                return 0, "open per-commit review findings for %s: none" % branch
            text = ["open per-commit review findings for %s:" % branch]
            text += [
                "  %s[%s] %s %s:%d -- %s"
                % (
                    "DEFERRED " if f.resolution_kind() == "deferred" else "",
                    f.severity,
                    f.id,
                    f.file,
                    f.line,
                    f.claim[:200],
                )
                for _p, f in rows
            ]
            return 0, "\n".join(text)
        if len(args) < 2:
            return 2, VERB_USAGE
        if not branch:
            return 1, "refused: HEAD is on no branch, so no review directory applies"
        items = items_loader() if args[1] == "waived" else None
        try:
            args = [strip_repo_label(root, branch, args[0]), *args[1:]]
        except ValueError as exc:
            return 1, "refused: %s" % exc
        where, owner = mark_target(root, branch, args[0])
        moved = (
            ""
            if owner == branch
            else " (the reviewed commit is the landing branch %s's: its record is marked in %s)"
            % (owner, where)
        )
        try:
            path = mark(
                where, owner, args[0], args[1], args[2:], me, items=items, asked_ok=asked_ok
            )
        except ValueError as exc:
            return 1, "refused: %s%s" % (
                exc,
                ""
                if owner == branch
                else " (the finding belongs to the landing branch %s's record in %s; nothing was written there)"
                % (owner, where),
            )
        return 0, "marked %s %s in %s; the change rides the next commit (or --review-commit)%s" % (
            args[0],
            args[1],
            path,
            moved,
        )
    if name == "--review-commit":
        if not branch:
            return 0, "no finished review file is waiting (HEAD is on no branch)"
        return commit_reviews(root, branch)
    if name == "--review-run":
        if not branch:
            return 0, "unreviewed commits: none (HEAD is on no branch)"
        label = _opt(args, "--repo", "console")
        rest = list(args)
        if "--repo" in rest:
            i = rest.index("--repo")
            del rest[i : i + 2]
        shas = rest
        if not shas:
            st = branch_state(root, branch)
            if not st["uncovered"]:
                return 0, "unreviewed commits on %s: none" % branch
            return 0, "unreviewed commits on %s:\n%s" % (
                branch,
                "\n".join(
                    "  %s %s: %s" % (lb, sha[:8], run_command(lb, sha, branch))
                    for lb, sha in st["uncovered"]
                ),
            )
        path = run_review(root, label, shas[0], branch)
        return 0, "review written: %s" % path if path else "nothing written (see the reason above)"
    return 2, VERB_USAGE


# --------------------------------------------------------------------------- the one-shot migration (PLAN-clean-review-ledger D5)


def migration_snapshot(root):
    """{branch_dir_name: (by_sha keys, by_patch keys, {sha: (verdict, labels, repo, parent, patch_id)})} for every directory under agent/reviews/: what coverage and labels read, which the migration must leave unchanged."""
    top = pathlib.Path(root) / REVIEWS_REL
    snap = {}
    for d in sorted(p for p in top.iterdir() if p.is_dir()) if top.is_dir() else []:
        by_sha, by_patch = review_index(root, d.name)
        records, _bad = dir_records(d)
        recs = {
            r.sha: (
                r.verdict,
                json.dumps(r.labels, sort_keys=True),
                r.repo,
                r.parent,
                r.patch_id,
            )
            for _p, r in records
        }
        snap[d.name] = (sorted(by_sha), sorted(by_patch), recs)
    return snap


def _drop_ledger_lines(path, shas):
    """Remove the lines naming `shas` from one ledger under its flock, keeping every other line byte for byte: the migration's undo, which must not lose a line a live reviewer appended meanwhile. An emptied ledger is deleted."""
    import fcntl

    with open(path, "r+", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            kept = []
            for line in fh.read().splitlines(keepends=True):
                try:
                    sha = json.loads(line).get("sha")
                except (ValueError, AttributeError):
                    sha = None
                if sha not in shas:
                    kept.append(line)
            fh.seek(0)
            fh.truncate()
            fh.write("".join(kept))
            fh.flush()
            os.fsync(fh.fileno())
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)
    if not "".join(kept).strip():
        pathlib.Path(path).unlink()


def ledger_migrate(root, write=False, codec=None, snapshot=None, log=print):
    """`--ledger-migrate [--write]`: turn every eligible `<sha40>.md` into a ledger line and delete the file. Returns an exit code.

    Each eligible record's line is parsed back with `parse_ledger` and must equal the parsed `.md` field by field before anything is written. With `--write`, the coverage and label snapshot is taken before and after; a difference restores every file from memory and exits 1. A dry run (the default) changes nothing and prints the counts. A second run finds no eligible `.md` and is a no-op. `codec` and `snapshot` are seams for the tests.
    """
    codec = codec or ledger_line
    snapshot = snapshot or migration_snapshot
    root = pathlib.Path(root)
    top = root / REVIEWS_REL
    plan: dict[pathlib.Path, list] = {}
    problems: list[str] = []
    kept: dict[str, int] = {}
    for d in sorted(p for p in top.iterdir() if p.is_dir()) if top.is_dir() else []:
        for path in sorted(d.glob("*.md")):
            review, _err = read_review(path)
            if review is None or not ledger_eligible(review):
                kept[d.name] = kept.get(d.name, 0) + 1
                continue
            line = codec(review)
            back, errors = parse_ledger(line)
            if errors or len(back) != 1:
                problems.append("%s: the ledger line does not parse (%s)" % (path, errors[:1]))
                continue
            want, got = dataclasses.asdict(review), dataclasses.asdict(back[0])
            diff = sorted(k for k in want if want[k] != got.get(k))
            if diff:
                problems.append(
                    "%s: round-trip mismatch on %s (%s)"
                    % (
                        path,
                        ", ".join(diff),
                        "; ".join("%s %r != %r" % (k, want[k], got.get(k)) for k in diff),
                    )
                )
                continue
            plan.setdefault(d, []).append((path, review, line))
    for d in sorted(set(plan) | {top / k for k in kept}):
        log(
            "%s: %d line(s) to append, %d file(s) to delete, %d .md kept"
            % (d.name, len(plan.get(d, [])), len(plan.get(d, [])), kept.get(d.name, 0))
        )
    total = sum(len(v) for v in plan.values())
    log("total: %d line(s), %d file(s) deleted, %d .md kept" % (total, total, sum(kept.values())))
    if problems:
        log("refused: %d record(s) do not round-trip, nothing written:" % len(problems))
        for problem in problems:
            log("  " + problem)
        return 1
    if not write or not total:
        log("dry run: nothing written (pass --write)" if not write else "nothing to migrate")
        return 0
    before = snapshot(root)
    saved = {path: path.read_bytes() for items in plan.values() for path, _r, _l in items}
    appended: dict[pathlib.Path, set[str]] = {}
    for d, items in plan.items():
        for _path, review, line in sorted(items, key=lambda it: (it[1].reviewed_at, it[1].sha)):
            if append_clean(root, d.name, review, line=line):
                appended.setdefault(d / LEDGER_NAME, set()).add(review.sha)
        for path, _review, _line in items:
            path.unlink()
    after = snapshot(root)
    if after != before:
        for path, data in saved.items():
            path.write_bytes(data)
        for lp, shas in appended.items():
            _drop_ledger_lines(lp, shas)
        changed = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
        log(
            "refused: the coverage or label snapshot changed in %s; every file was restored"
            % ", ".join(changed)
        )
        return 1
    log("migrated %d record(s); coverage and labels are unchanged" % total)
    return 0


# --------------------------------------------------------------------------- CLI

USAGE = """usage:
  wl_review.py --run <sha> --branch <branch> [--repo <console|private/x>] [--root <console>]   review one commit now
  wl_review.py --status [--branch <branch>]                                                    print the branch's review state
  wl_review.py --check [--branch <branch>] [--expect-tip <sha>]                                exit 1 while the branch has review refusals (an open blocking or any deferred finding, or a walked tip that lacks <sha>), 0 when clean
  wl_review.py --ledger-migrate [--write]                                                      move every eligible <sha40>.md into its branch's clean.jsonl (dry run by default)
"""


def _opt(argv, name, default=""):
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return argv[i + 1]
    return default


def main(argv):
    if os.environ.get("COMMIT_REVIEW_CHILD") and "--run" not in argv:
        return 0
    if not argv or argv[0] in ("-h", "--help"):
        sys.stdout.write(USAGE)
        return 0 if argv else 2
    # No --root: the bound tree the command was typed in (review_root), so --check and --status typed in the landing tree judge the PR branch's records there. A root that is a lease tree, given or the file's own, is its main checkout (records_root).
    root = records_root(_opt(argv, "--root", "")) if "--root" in argv else review_root(CONSOLE_ROOT)
    if argv[0] == "--run" and len(argv) >= 2:
        branch = _opt(argv, "--branch") or current_branch(root)
        if not branch:
            sys.stderr.write("no branch: pass --branch\n")
            return 2

        def log(msg):
            print("%s %s" % (now_iso(), msg), flush=True)

        path = run_review(
            root,
            _opt(argv, "--repo", "console"),
            argv[1],
            branch,
            lock_held="--lock-held" in argv,
            log=log,
        )
        print(path or "nothing written")
        # The security checklist learns from the record at its own cadence (wl_reviewsec.maybe_learn); a failure is logged and never changes the review's exit.
        try:
            import wl_reviewsec

            wl_reviewsec.maybe_learn(root, log=log)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            log("security learner failed: %s: %s" % (type(exc).__name__, exc))
        return 0
    if argv[0] == "--check":
        branch = _opt(argv, "--branch") or current_branch(root)
        reasons, lines = check_state(
            root, branch, label=_opt(argv, "--repo", None), expected_tip=_opt(argv, "--expect-tip")
        )
        print(
            "per-commit reviews for %s: %s"
            % (
                branch or "<no branch>",
                ("refused (%s)" % ", ".join(reasons)) if reasons else "clean",
            )
        )
        for line in lines:
            print("  " + line)
        return 1 if reasons else 0
    if argv[0] == "--ledger-migrate":
        return ledger_migrate(root, write="--write" in argv)
    if argv[0] == "--status":
        branch = _opt(argv, "--branch") or current_branch(root)
        lines = describe(branch_state(root, branch, extra_repos=branch_repos(root, branch)))
        print(
            "per-commit reviews for %s: %s"
            % (branch, "%d line(s) to settle" % len(lines) if lines else "clean")
        )
        for line in lines:
            print("  " + line)
        return 0
    sys.stderr.write(USAGE)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Merge discipline for `gh pr merge`:
  0. Who adds the `operational-reason` label (review f4b0e9f3.2). The label
     admits a merge the plan gate (arm 4) refused, so the session the gate
     refused cannot grant it: an agent command that adds it is refused
     unless it carries an `ASKED:<YYYY-MM-DDTHH:MM>Z` minute matching an
     AskUserQuestion answer in the payload's transcript within 300 s
     (`wl_checks._asked_in_transcript`, the proof block_unasked_release
     uses). The adds read: `gh pr|issue edit|create` with `--add-label`,
     `--label` or `-l`; `gh label create|edit`; `gh api` POST, PUT or PATCH
     to `issues|pulls/<n>/labels` or `repos/<o>/<r>/labels[/<name>]` whose
     fields name it or whose body comes from `--input` or `@file`; a
     `gh api graphql` label mutation (labels go by node id there, so every
     one asks, a removal by `labelIds` included); `curl`/`wget` sending to
     those endpoints a body that names it or that the text does not show.
     REST and CLI removals, reads and other labels pass. The plan gate's refusal names the operator as
     the label's source, never the REST call that adds it.
  1. --admin is banned OUTRIGHT (no green-escape, operator ruling 2026-07-22).
     The old flow admin-merged over a still-pending pointer-bump CI run and
     left every merged PR permanently red; the pointer-bump fast path makes
     the wait minutes, so --admin has no remaining legitimate use here.
  2. --auto defers only the CI-green requirement (GitHub enforces that at
     merge time). Review hygiene is NOT a required check, so --auto still
     proves it NOW like an immediate merge does.
  3. Review hygiene = the per-commit review precondition AND zero unresolved
     review threads. The precondition: every commit since the base has a
     per-commit review record in agent/reviews/<branch>/ with no open finding
     at or above block_at (or of class security at any severity) and no deferred
     finding at any severity, and every
     record is committed (`python3 .claude/hooks/stop/wl_review.py --check`).
     It is judged on the PR's head branch (`headRefName`) by
     `wl_review.check_state`, locally and with no network call of its own,
     pinned to the PR's `headRefOid` from the same `gh pr view`, and it fails
     CLOSED when the reviewer module does not import. Threads are human review threads; nothing posts bot threads
     since the PR-level review was retired on 2026-10-02.
  4. The plan gate, console PR only (box L2 of PLAN-plan-per-pr-loop,
     `plan_gate.plan_merge_refusal`, shared with the fast-forward fallback in
     block_push_to_protected_branch): the plan-group verdict between the
     merge base with `origin/main` and `origin/<head>` (merge groups R2, R6,
     operator rulings #9ad8fc32). A group lit with an open box the PR
     touches, or a shipped group the PR reopens, refuses in block mode; a
     dark group merges freely. Any number of plans rides one PR (operator
     ruling #48709b8c), and no body line admits a merge (R7). The
     `operational-reason` PR label (`gh pr view --json labels`, ruling
     ASKED:2026-12-09T11:13Z) admits a refused or reopened group, never a
     shape row; labels that cannot be read refuse.
     Both --auto and immediate merges.
  5. The preview smoke, console PR only (box M1 of PLAN-preprod-simulation, D-merge): the PR head
     needs a `success` Smoke Test Preview job in the head's check rollup (the rollup ci-trace reads),
     or a matching receipt of the landing tree's local run (`wl_previewsmoke`); `skipped`,
     `cancelled`, an absent job and a receipt for another sha each refuse. Both --auto and immediate.
  6. The VM receipt, console PR only (ruling ASKED:2026-12-05, #c5ade565): a VERIFIED vm:check
     receipt on the PR head covering every VM side that `origin/main..head` touches,
     `_vm_receipt.pr_vm_deny`; a head touching no VM trigger path needs none. Both --auto and immediate.
  7. An immediate merge (no --auto) must additionally prove CI green NOW.
     Console gets all checks; other rediacc repos get the hygiene checks
     (their thread state feeds console's Submodule Branches gate).
     Network paths are NOT covered by the cases in `.claude/rediacc_hooks/tests/hookcases.py`; verification
     failures fail CLOSED.

PORT NOTE ON WHAT THE DIFFERENTIAL CAN AND CANNOT REACH. Under the harness's default `gh` stub (exit 1, nothing on stdout) every merge resolves to an empty `PRDATA`, so the corpus exercises arms 1 and 2 and stops at "could not resolve the PR". The review-record arm is covered instead by `tests/test_wl_review_check.py`, which drives `review_refusals` against a fixture branch; the thread
arm needs a live `gh` answer and stays uncovered here.
"""

import json
import pathlib
import re

from rediacc_hooks import commit_policy, hookio, plan_gate, shellscan, syspath
from rediacc_hooks.guards import _vm_receipt as RECEIPT
from rediacc_hooks.guards import tables
from rediacc_hooks.wellknown import GH_REPO

__getattr__ = tables("block_admin_merge", "EDGE_CASES")

CHAIN = "pre-bash"
ORDER = 26

# The outright ban is arm 1 and the whole 2026-07-22 ruling. Dropping it does not merely change a message: an --admin merge falls through to the ordinary resolution path and is judged as if it were a normal one.
DEFECT = (
    'if shellscan.flag_present(cmd, "admin") or any(_admin_word(r) for r in runs):',
    "if False:",
)

ADMIN_MESSAGE = (
    "❌ BLOCKED: 'gh pr merge --admin' is banned. It bypasses the required CI Complete check "
    "and is how merged PRs ended up permanently red (pointer-bump commits merged mid-run). "
    "The sanctioned path: wait for the fast-path CI run to go green (minutes for pointer-only "
    "pushes), then 'gh pr ready' and 'gh pr merge --rebase --auto'. If GitHub refuses a plain "
    "merge, the PR is not actually green -- fix that instead."
)

UNRESOLVABLE_MESSAGE = (
    "❌ BLOCKED: could not resolve the PR for 'gh pr merge' (repo %s, selector '%s'). Cannot "
    "verify green + resolved threads, so the merge is not allowed. Name the PR explicitly or "
    "re-run after checking 'gh pr view'."
)

NOT_GREEN_MESSAGE = (
    "❌ BLOCKED: immediate merge of console PR #%s requires CI Complete = SUCCESS on the "
    "current head (got: %s). Use 'gh pr merge --rebase --auto' to let GitHub merge at green, "
    "or wait for the run."
)

REVIEWS_MESSAGE = (
    "❌ BLOCKED: %s#%s (head branch %s) fails the per-commit review precondition: every "
    "commit since the base has a per-commit review record in agent/reviews/<branch>/ with no "
    "open finding at or above block_at (or of class security at any severity) and no deferred finding at any severity, and every "
    "record is committed. Refused: %s. A deferred finding is unfinished work: triage it, fix "
    "it this session, or, for an operator-only triage, waive it with the operator's ASKED: "
    "answer. Settle each line below ('python3 .claude/hooks/stop/wl_review.py --status' lists "
    "them), then re-check with 'python3 .claude/hooks/stop/wl_review.py --check'."
)

PLAN_MESSAGE = (
    "❌ BLOCKED: console PR #%s fails the plan gate (box L2 of agent/plans/PLAN-plan-per-pr-loop.md): "
    "%s. A console PR merges when no plan group it lights or reopens still has an open box "
    "(`npm run check:ci-plan-groups` prints every row); no body line admits a merge. Tick the boxes "
    "with their commits, keep the half-built group dark, or put new work in a new phase. A merge "
    "with the group open carries the `operational-reason` label, which is the operator's to "
    "add on %s#%s, never this session's: ask the operator, and add it only on their answer, "
    "with that answer's minute on the command (`OPERATIONAL_REASON_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z`), "
    "its reason a row of agent/ledgers/operational-reasons.jsonl."
)

LABEL_MESSAGE = (
    "❌ BLOCKED: %s adds the `operational-reason` label, which admits a merge the plan gate "
    "refused (CLAUDE.md pr.merge-condition, ruling ASKED:2026-12-09T11:13Z). The session the "
    "gate refused cannot grant its own exception (review f4b0e9f3.2): the label is the "
    "operator's to add. Ask the operator; on their answer, carry its minute on the command, "
    "`OPERATIONAL_REASON_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z <the command>`, matched against an "
    "AskUserQuestion answer in this session's transcript within 300 s, and record the reason as "
    "a row of agent/ledgers/operational-reasons.jsonl."
)

PREVIEW_MESSAGE = (
    "❌ BLOCKED: console PR #%s has no green preview smoke on its head: %s. CI Complete treats a skipped "
    "Smoke Test Preview as passing, so the merge reads the job itself (agent/plans/PLAN-preprod-simulation.md "
    "D-merge). Wait for the job to succeed, or run `PYTHONPATH=.ci python3 -m rediacc_ci.ops.preview_smoke_local` "
    "from the landing tree: its receipt for this head counts."
)

THREADS_MESSAGE = (
    "❌ BLOCKED: %s#%s has %s unresolved review thread(s). Reply substantively and resolve "
    "them (GraphQL resolveReviewThread) before merging -- an open review thread is a "
    "reviewer's question the PR has not answered."
)

GRAPHQL = (
    "query($o: String!, $r: String!, $n: Int!) { repository(owner: $o, name: $r) { "
    "pullRequest(number: $n) { reviewThreads(first: 100) { nodes { isResolved } } } } }"
)

JQ_UNRESOLVED = (
    "[.data.repository.pullRequest.reviewThreads.nodes[] | select(.isResolved | not)] | length"
)

# The per-commit reviewer lives beside the Stop hook; the review arm imports it from here.
STOP_DIR = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop"

# REST parity for the --admin ban. `gh api .../pulls/<n>/merge -X PUT` reaches the SAME GitHub merge mutation as `gh pr merge` and carries no `gh pr` verb, so it is invisible to gh_pr_at_command_pos below -- without this arm it merges over the --admin ban, the CI-green check, the per-commit review precondition and the review-thread check all at once. Endpoint and method are matched INDEPENDENTLY
# because `gh api` flags are order-independent (the method flag may precede or follow the endpoint), reusing the split-on-shell-separators idiom block_raw_pr_body_edit.py:246-249 already uses for the sanctioned PATCH form, rather than a new shared shellscan helper for a three-line regex.
API_VERB = hookio.rx(r"^[{S}]*gh[{S}]+api([{S}]|$)")
API_MERGE_ENDPOINT = r"pulls/[0-9]+/merge"
API_PUT_METHOD = hookio.rx(r"(^|[{S}])(-X|--method)[{S}]+PUT([{S}]|$)")

REST_MERGE_MESSAGE = (
    "❌ BLOCKED: 'gh api .../pulls/<n>/merge' is banned outright. It reaches the same "
    "GitHub mutation as 'gh pr merge' but skips the --admin ban, the CI-green check, "
    "the per-commit review precondition and the review-thread check entirely -- this guard has no way to "
    "verify any of that against a raw REST call. The sanctioned path: 'gh pr ready' "
    "once CI Complete is green, then 'gh pr merge --rebase --auto'."
)


# THE PR'S OWN TREE (agent/plans/PLAN-two-track-merge-dev.md, box LT12). Review records stay with the branch's tree, so with a landing record the review precondition and the plan gate read the tree that holds the PR's head branch (`_pr_tree`), not the session root: a merge of the landing PR typed in the development tree read the development tree's `agent/reviews/<head>/`, which never holds them. Planted, every head is judged in the root again.
TWO_TREE_DEFECT = ("tree = _pr_tree(root, head)", "tree = root")


def _pr_tree(root, head):
    """The tree holding the PR head branch `head`: the landing tree for the record's branch, else the bound tree that has it checked out, else `root` (also with no record, the reading before it existed)."""
    trees = commit_policy.bound_trees(root)
    if len(trees) < 2 or not head:
        return root
    record = commit_policy.landing_record(root)
    if record and head == record["branch"]:
        return record["path"]
    for tree in trees:
        if commit_policy.current_branch(tree, foreign=True) == head:
            return tree
    return root


def _admin_word(run):
    """Whether a walked `gh pr merge` hands gh `--admin` (or `--admin=<v>`), read from the words bash expands as well as the typed ones."""
    return any(w == "--admin" or w.startswith("--admin=") for w in [*run.argv, *(run.xargv or ())])


def review_refusals(root, branch, repo, head_sha=""):
    """(reasons, lines) of the per-commit review precondition for the PR head `branch` of `repo`. Fails CLOSED: an import or runtime error, or an empty `head_sha`, is itself a refusal. No network call of its own: `head_sha` is the PR's `headRefOid` from the `gh pr view` already made, and pins the walked tip to it (`stale-tip` when this clone's ref lacks it, finding 71afd29f.3)."""
    if not head_sha:
        # The pin is not optional: without the PR's headRefOid the walked tip could be stale and the gate would judge it silently.
        return (
            ["unverifiable"],
            [
                "the PR head sha (headRefOid) is missing from the `gh pr view` answer, so the walked tip cannot be pinned to it"
            ],
        )
    try:
        syspath.on_sys_path(STOP_DIR)
        import wl_review

        label = "console" if repo == GH_REPO else "private/" + repo.rsplit("/", 1)[-1]
        return wl_review.check_state(pathlib.Path(root), branch, label=label, expected_tip=head_sha)
    except Exception as exc:
        return (
            ["unverifiable"],
            ["the per-commit review check could not run (%s: %s)" % (type(exc).__name__, exc)],
        )


def _jq_number(text):
    """`jq -r '.number // empty'` over PRDATA, empty input included."""
    if text == "":
        return ""
    try:
        doc = json.loads(text)
    except ValueError:
        return ""
    if not isinstance(doc, dict):
        return ""
    value = doc.get("number")
    if value is None or value is False:
        return ""
    return value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))


def _jq_head_ref(text):
    """`.headRefName // empty` over PRDATA."""
    try:
        doc = json.loads(text) if text else None
    except ValueError:
        return ""
    value = doc.get("headRefName") if isinstance(doc, dict) else None
    return value if isinstance(value, str) else ""


def _jq_head_oid(text):
    """`.headRefOid // empty` over PRDATA, "" unless it is a full sha."""
    try:
        doc = json.loads(text) if text else None
    except ValueError:
        return ""
    value = doc.get("headRefOid") if isinstance(doc, dict) else None
    return value if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{40}", value) else ""


def _jq_rollup(text):
    """`.statusCheckRollup` over PRDATA, None when absent or not a list."""
    try:
        doc = json.loads(text) if text else None
    except ValueError:
        return None
    value = doc.get("statusCheckRollup") if isinstance(doc, dict) else None
    return value if isinstance(value, list) else None


def preview_refusal(rollup, tree, head_oid):
    """ "" when the head has a green preview smoke or a matching receipt, else the reason. Fails CLOSED: a reader that does not import is a refusal."""
    try:
        syspath.on_sys_path(STOP_DIR)
        import wl_previewsmoke

        return wl_previewsmoke.refusal(rollup, tree, head_oid)
    except Exception as exc:
        return "the preview smoke check could not run (%s: %s)" % (type(exc).__name__, exc)


def _jq_labels(text):
    """`.labels` over PRDATA, None when it is absent or not a list (unreadable labels)."""
    try:
        doc = json.loads(text) if text else None
    except ValueError:
        return None
    value = doc.get("labels") if isinstance(doc, dict) else None
    return value if isinstance(value, list) else None


def _jq_conclusion(text):
    """`[.statusCheckRollup[] | select(.name == "CI Complete")] | first | .conclusion // "ABSENT"`.

    `first` of an EMPTY array is `null`, and `null.conclusion` is `null` in jq rather than an error, so the alternative supplies "ABSENT" -- which is why an absent check and a check with no conclusion read the same here.
    """
    if text == "":
        return ""
    try:
        doc = json.loads(text)
    except ValueError:
        return ""
    if not isinstance(doc, dict) or not isinstance(doc.get("statusCheckRollup"), list):
        return ""
    picked = [
        node
        for node in doc["statusCheckRollup"]
        if isinstance(node, dict) and node.get("name") == "CI Complete"
    ]
    if not picked:
        return "ABSENT"
    value = picked[0].get("conclusion")
    if value is None or value is False:
        return "ABSENT"
    return value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))


def _rest_merge(scan, cmd):
    """Does `cmd` merge a PR through `gh api .../pulls/<n>/merge` with a PUT, in any spelling of the method (`-X PUT`, `-XPUT`, `--method=PUT`)?

    Read from each walked `gh api` call; only a command the walk finds none in keeps the text match, which saw the long `-X PUT` spelling alone until 2026-10-07.
    """
    calls = shellscan.gh_runs(cmd, ("api",))
    if calls:
        for call in calls:
            parsed = shellscan.gh_args(call.argv)
            if re.search(r"pulls/[0-9]+/merge$", shellscan.gh_api_endpoint(parsed)) and (
                shellscan.gh_api_method(parsed) == "PUT"
            ):
                return True
        return False
    # Split SCAN on the shell separators, keep the segment(s) with `gh api` at command position, then require the merge endpoint and the PUT method independently, since either flag may come first on the line.
    split = hookio.sed_sub(r"[;&|()`]", "\n", scan)
    api_lines = hookio.grep_lines(API_VERB, split)
    api_lines = [line for line in api_lines if hookio.grep_q_line(API_MERGE_ENDPOINT, line)]
    api_segs = hookio._command_substitution(hookio._grep_out(api_lines))
    return bool(api_segs and hookio.grep_q(API_PUT_METHOD, api_segs))


# --------------------------------------------------------------------------- arm 0: who adds the label (review f4b0e9f3.2)

# Labels are case-insensitive on GitHub, so `Operational-Reason` is the same label.
_LABEL = re.compile(re.escape(plan_gate.OPERATIONAL_LABEL), re.IGNORECASE)
# The REST endpoints that put a label on a PR or create or rename one: `repos/<o>/<r>/issues|pulls/<n>/labels` and `repos/<o>/<r>/labels[/<name>]`, as `shellscan.gh_api_endpoint` returns them.
_LABELS_PATH = re.compile(
    r"^(?:api/v3/)?repos/[^/]+/[^/]+/(?:(?:issues|pulls)/[^/]+/labels|labels(?:/[^/]+)?)$"
)
_LABELS_URL = re.compile(
    r"^(?:https?://)?api\.github\.com/repos/[^/?#]+/[^/?#]+/"
    r"(?:(?:issues|pulls)/[^/?#]+/labels|labels(?:/[^/?#]+)?)/?(?:[?#].*)?$",
    re.IGNORECASE,
)
# GraphQL names a label by its node id, which no text read can resolve, so every label-setting mutation is judged as an add.
_LABEL_MUTATION = re.compile(r"\baddLabelsToLabelable\b|\blabelIds\b|\b(?:create|update)Label\b")
# The `gh pr|issue edit|create` and `gh label create|edit` flags whose values name a label.
_LABEL_FLAGS = {"--add-label": True, "--label": True, "-l": True, "--name": True, "-n": True}
_CURL_SENDS = ("-d", "--data", "--json", "-F", "--form", "-T", "--upload-file", "--post", "--body")
_FILE_BODIES = ("-T", "--upload-file", "--post-file", "--body-file")


def _names_label(value):
    """Whether one flag value or operand names the label: a comma list (`bug,operational-reason`), or a value the walk could not evaluate, which may."""
    if shellscan.unresolved(value):
        return True
    return any(_LABEL.fullmatch(part.strip().strip("'\"")) for part in re.split(r"[,=]", value))


def _flag_values(words):
    """The values of every label-naming flag in `words`: `--flag v`, `--flag=v`, and pflag's attached shorthand `-lv` and `-l=v` (review e587bc74.1)."""
    out = []
    for i, word in enumerate(words):
        name, eq, value = word.partition("=")
        if not eq and len(word) > 2 and word[:2] in _LABEL_FLAGS and word[1] != "-":
            name, eq, value = word[:2], "=", word[2:]
        if name in _LABEL_FLAGS:
            if eq:
                out.append(value)
            elif i + 1 < len(words):
                out.append(words[i + 1])
    return out


def _verb(words):
    """The verb of `gh <group> ...` (`words` after the group), skipping `-R/--repo <x>` as gh does."""
    i = 0
    while i < len(words):
        word = words[i]
        if word in ("-R", "--repo"):
            i += 2
            continue
        if word.startswith("-"):
            i += 1
            continue
        return word, words[i + 1 :]
    return "", []


def _gh_label_add(words, text):
    """Which label-adding shape a walked `gh` call is (`words` after `gh`), or ""."""
    if not words:
        return ""
    group = words[0]
    if group in ("pr", "issue"):
        verb, rest = _verb(words[1:])
        if verb in ("edit", "create", "new") and any(_names_label(v) for v in _flag_values(rest)):
            return "`gh %s %s`" % (group, verb)
        return ""
    if group == "label":
        verb, rest = _verb(words[1:])
        if verb == "create" and rest and _names_label(rest[0]):
            return "`gh label create`"
        if verb == "edit" and any(_names_label(v) for v in _flag_values(rest)):
            return "`gh label edit`"
        return ""
    if group != "api":
        return ""
    parsed = shellscan.gh_args(words)
    endpoint = shellscan.gh_api_endpoint(parsed)
    if endpoint == "graphql":
        return "a `gh api graphql` label mutation" if _LABEL_MUTATION.search(text) else ""
    if not _LABELS_PATH.match(endpoint) or shellscan.gh_api_method(parsed) not in (
        "POST",
        "PUT",
        "PATCH",
    ):
        return ""
    fields = [*parsed.values("field"), *parsed.values("raw-field")]
    # A body read from a file or stdin is not judged by its text: an `--input` add of any label asks.
    if parsed.values("input") or any(
        _LABEL.search(f) or shellscan.unresolved(f) or f.partition("=")[2].startswith("@")
        for f in fields
    ):
        return "`gh api` %s to `%s`" % (shellscan.gh_api_method(parsed), endpoint)
    return ""


def _curl_method(words):
    """The method a `curl -X/--request` or `wget --method` names, upper-cased, or "" when none is named."""
    method = ""
    for i, word in enumerate(words):
        nxt = words[i + 1] if i + 1 < len(words) else ""
        if word in ("-X", "--request", "--method"):
            method = nxt
        elif word.startswith(("--request=", "--method=")):
            method = word.partition("=")[2]
        elif word.startswith("-X") and len(word) > 2:
            method = word[2:]
    return method.upper()


def _curl_label_add(words, text):
    """Whether a walked `curl`/`wget` sends to a GitHub labels endpoint a body that names the label or that the text does not show.

    A call that sends no body and names no method, or DELETE, GET or HEAD, is a removal or a read and passes; a body flag makes it a send whatever method a word names. Any other send asks when the label is in the text, when a non-URL word holds an `@` (curl's `-d @f`, `-F labels=@f`, `--data-urlencode labels@f`, stdin's `@-`) or a value the walk could not evaluate (`-d "$(cat f)"`), or when a flag sends a file (`-T`, `--upload-file`, `--post-file`, `--body-file`), reviews e587bc74.2 and 885bd931.1.
    """
    urls = [w for w in words if _LABELS_URL.match(w)]
    if not urls:
        return False
    # A word that sends a body makes the call a send whatever method a word names: `-d -XDELETE` is a data value, and curl still POSTs (review 12dc132a.1).
    if not any(w.startswith((*_CURL_SENDS, *_FILE_BODIES)) for w in words) and (
        _curl_method(words) in ("", "DELETE", "GET", "HEAD")
    ):
        return False
    rest = [w for w in words if w not in urls]
    return (
        bool(_LABEL.search(text))
        or any("@" in w or shellscan.unresolved(w) for w in rest)
        or any(w.startswith(_FILE_BODIES) for w in rest)
    )


def label_add(cmd):
    """The label-adding shape `cmd` runs, or "": each walked call is read from its typed and its expanded words, a `sh -c` payload included."""
    if not re.search(r"gh|curl|wget", cmd):
        return ""
    runs = shellscan.every_run(cmd)
    for run_ in runs:
        name = shellscan._base(run_.name)
        if name not in ("gh", "curl", "wget"):
            continue
        views = [list(run_.argv)]
        if run_.xargv is not None:
            views.append(list(run_.xargv))
        text = "\n".join([*(w for v in views for w in v), run_.feed or ""])
        for words in views:
            if name == "gh":
                found = _gh_label_add(words, text)
                if found:
                    return found
            elif _curl_label_add(words, text):
                return "`%s` to a GitHub labels endpoint" % name
    return ""


def _operator_answered(ev, cmd):
    """True when an `ASKED:` minute on `cmd` matches an AskUserQuestion answer in the payload's transcript (`wl_checks._asked_in_transcript`, imported, never copied)."""
    transcript = ev.field("transcript_path")
    if not transcript:
        return False
    syspath.on_sys_path(STOP_DIR)
    try:
        import wl_checks
    except ImportError as exc:
        ev.warn(
            "block-admin-merge: wl_checks could not import (%s), so no ASKED: minute can be "
            "proven." % exc
        )
        return False
    return bool(wl_checks._asked_in_transcript(cmd, transcript))


def run(ev):
    cmd = ev.field("tool_input", "command")
    # Arm 0, before every merge anchor: a label add is no merge, and the label it adds admits one.
    found = label_add(cmd)
    if found and not _operator_answered(ev, cmd):
        ev.warn(LABEL_MESSAGE % found)
        return hookio.DENY
    # Bypass-resistant command scanning (unwraps sh -c/eval payloads, strips
    # heredocs+prose, matches --flag=value forms). A commit message MENTIONING
    # "gh pr merge --admin" must not trip the ban, but `sh -c 'gh pr merge
    # --admin'` and `--admin=true` MUST. See lib/command-scan.sh.
    scan = shellscan._command_substitution(shellscan.scan_target(cmd))

    # REST bypass, checked before the `gh pr` early return two lines down: a REST call carries no `gh pr merge` verb, so that anchor treats it as out of scope and everything below is skipped for a command reaching the identical mutation.
    if _rest_merge(scan, cmd):
        ev.warn(REST_MERGE_MESSAGE)
        return hookio.DENY

    # Every merge is read from its own walked call (`shellscan.gh_args`): `-R=x`, `-Rx` and `--repo 'x'` name the repo they name, and the PR is the first OPERAND wherever the flags sit (`gh pr merge --repo x 66` is #66, which the text reader took to be a PR called "x"). Measured 2026-10-07. Only a command the walk finds no merge in keeps the text reader.
    runs = shellscan.gh_pr_runs(cmd, "merge")
    if not runs and not shellscan.gh_pr_at_command_pos(scan, "merge"):
        return hookio.ALLOW

    # SCAN is the only parsed view: it already carries the prose-stripped command plus any unwrapped shell-wrapper payload. A second, separately-built stripped view used to exist for field parsing; keeping two views in sync is the drift hazard lib/command-scan.sh already records, so fields are read from SCAN.

    # --admin ban: match the flag in ANY form on the raw command (=value,
    # assignment, inside a wrapper payload). Over-blocking is the safe direction.
    # The raw text misses a flag that only expansion spells (review a7b3a36f.2): `A=--adm; gh pr merge 42 ${A}in`, `X=-; eval "gh pr merge 42 $X-admin"` and the `bash -c` form passed the ban (rc 0 against a green PR, 2026-10-15), so each walked merge's expanded words are read too.
    if shellscan.flag_present(cmd, "admin") or any(_admin_word(r) for r in runs):
        ev.warn(ADMIN_MESSAGE)
        return hookio.DENY

    # CLAUDE_PROJECT_DIR is unset outside hook invocation (e.g. the harness);
    # fall back to the git toplevel so the script path stays absolute.
    root = ev.env("CLAUDE_PROJECT_DIR", "")
    if root == "":
        root = hookio.git_out(["rev-parse", "--show-toplevel"])
    cwd = ev.field("cwd")

    merges = []
    for run_ in runs:
        parsed = shellscan.gh_args(run_.argv)
        if parsed.on("help"):
            continue
        sel = parsed.operands[0] if parsed.operands else ""
        repo = shellscan.gh_run_repo(run_, cwd, ev.env("GH_REPO"))
        # A repo the walk cannot evaluate (`-R $R`, `GH_REPO=$(...)`) may be one of ours, and an unknown merge is the unresolvable one (#9de9a8e9).
        if repo == shellscan.UNRESOLVED_REPO:
            ev.warn(UNRESOLVABLE_MESSAGE % ("<unresolvable: name it literally>", sel or "?"))
            return hookio.DENY
        merges.append((repo, parsed.on("auto"), sel))
    if not runs:
        # Every field (repo, selector, --auto) is read from the SEGMENT that carries this `gh pr merge`, and EACH merge on the line is checked on its own. Parsing line-wide cross-attributed fields between sibling invocations -- observed live: `gh pr view 94 --repo rediacc/renet; gh pr merge 66 --repo rediacc/account` resolved as rediacc/renet#66, an unrelated long-merged PR, and
        # blocked the merge on THAT PR's threads. It also examined only one of several merges on a line. See hook_gh_pr_segment.
        segs = shellscan.gh_pr_segment(scan, "merge")
        records, _ = shellscan._records(shellscan._here_string(segs))
        for seg in records:
            if seg == "":
                continue
            merges.append(
                (
                    shellscan.target_repo(seg, scan, cwd),
                    shellscan.flag_present(seg, "auto"),
                    shellscan._command_substitution(shellscan.pr_selector(seg, "merge")),
                )
            )
    for repo, auto, sel in merges:
        if not hookio.case_glob(repo, "rediacc/*"):
            continue

        # `${SEL:+"$SEL"}` -- the argument is present only when SEL is not empty.
        view = ["timeout", "20", "gh", "pr", "view"]
        if sel != "":
            view.append(sel)
        view += ["--repo", repo, "--json", "number,statusCheckRollup,headRefName,headRefOid,labels"]
        prdata = hookio.run_out(view)
        num = _jq_number(prdata)
        if num == "":
            ev.warn(UNRESOLVABLE_MESSAGE % (repo, sel if sel != "" else "<current branch>"))
            return hookio.DENY

        if not auto and repo == GH_REPO:
            conclusion = _jq_conclusion(prdata)
            if conclusion != "SUCCESS":
                ev.warn(
                    NOT_GREEN_MESSAGE
                    % (num, conclusion if conclusion != "" else "verification failed")
                )
                return hookio.DENY

        # The plan gate (box L2), console only: the PR's plan read at the PR head's remote-tracking ref when this checkout has it, else the working tree. Unreadable labels refuse when a row needs the `operational-reason` label.
        head = _jq_head_ref(prdata)
        tree = _pr_tree(root, head)
        if repo == GH_REPO:
            rev = ""
            if head and commit_policy.git(
                ["rev-parse", "--verify", "-q", "refs/remotes/origin/%s^{commit}" % head], cwd=tree
            ):
                rev = "refs/remotes/origin/%s" % head
            refusal = plan_gate.plan_merge_refusal(tree, _jq_labels(prdata), rev=rev, pr=num)
            if refusal:
                ev.warn(PLAN_MESSAGE % (num, refusal, repo, num))
                return hookio.DENY

        # The preview smoke (box M1), console only: a `success` job on the head, or the landing tree's receipt for it.
        if repo == GH_REPO:
            why = preview_refusal(_jq_rollup(prdata), tree, _jq_head_oid(prdata))
            if why:
                ev.warn(PREVIEW_MESSAGE % (num, why))
                return hookio.DENY

        # The VM receipt (ruling #c5ade565), console only, --auto and immediate: `_vm_receipt.pr_vm_deny`.
        if repo == GH_REPO and RECEIPT.pr_vm_deny(
            ev, "gh pr merge", num, tree, _jq_head_oid(prdata)
        ):
            return hookio.DENY

        # The per-commit review precondition (both --auto and immediate), judged on the PR's head branch from the local tree. An unreadable head branch or a reviewer module that does not import refuses: the precondition is unverifiable, and unverifiable never merges.
        reasons, lines = review_refusals(tree, head, repo, _jq_head_oid(prdata))
        if reasons:
            ev.warn(REVIEWS_MESSAGE % (repo, num, head or "unknown", ", ".join(reasons)))
            ev.warn_raw("".join("  %s\n" % line for line in lines))
            return hookio.DENY

        owner = repo.split("/", 1)[0]
        name = repo.rsplit("/", 1)[-1]
        unresolved = hookio.run_out(
            [
                "timeout",
                "20",
                "gh",
                "api",
                "graphql",
                "-f",
                "query=%s" % GRAPHQL,
                "-f",
                "o=%s" % owner,
                "-f",
                "r=%s" % name,
                "-F",
                "n=%s" % num,
                "--jq",
                JQ_UNRESOLVED,
            ]
        )
        if unresolved == "" or unresolved != "0":
            ev.warn(
                THREADS_MESSAGE % (repo, num, unresolved if unresolved != "" else "unverifiable")
            )
            return hookio.DENY
    return hookio.ALLOW

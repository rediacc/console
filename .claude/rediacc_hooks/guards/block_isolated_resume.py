"""Refuse a SendMessage that resumes a worktree-isolated agent on work outside its own tree.

THE DEFECT (#a53de37c, twice on 2026-12-16). An agent spawned with `isolation: "worktree"` is confined by the harness to its own new worktree: every write and every git command elsewhere is refused ("its writes are limited to that folder", "a worktree-isolated agent's git commands must stay in its own worktree"). A resume that sends such an agent into a named lease, or asks it to cut a new one, costs its whole run. `block_writer_brief` refuses the same pairing at spawn time; this guard covers the resume, which the spawn guard never sees.

THE DECISION, for a SendMessage call:
  1. the addressee (`to`, any ` [ref]` suffix dropped) is looked up in the isolation record `wl_spawntrack.ISOLATED_REL`, which the PostToolUse spawn tracker appends for every spawn; an agent the record does not know, or one spawned without isolation, ADMITS;
  2. for an isolated agent the message REFUSES when it carries a `Works-In-Lease:` line, names a `.claude/worktrees/<id>` other than the agent's own tree, or asks for a new lease (`cut a new lease`, `./run.sh worktree lease` with no `--reseed`), a lease line under negation wording on its own sentence ("never cut a new lease") excepted;
  3. the refusal names both exits: resume the agent on work inside its own tree, or start a fresh writer without isolation for the other tree.

ORDER 6, behind the three spawn guards: each of them leaves a non-spawn tool at once, so a SendMessage reaches this guard without a claim written, and `block_plan_concurrency` stays the last guard that refuses a spawn.

FAILS OPEN, LOUDLY. A reader that will not import admits with a named stderr line; a missing record admits silently, since it means no spawn has been recorded yet.

STDERR ONLY. warn_writer_brief owns this chain's stdout.

ITS EVIDENCE. `OWN_SUITE = True`: `test-block_isolated_resume.py` beside it drives it through the dispatcher against a fixture record, both directions, and plants DEFECT.
"""

import re

from rediacc_hooks import hookio, syspath
from rediacc_hooks.guards import tables

CHAIN = "pre-agent"
OWN_SUITE = True
ORDER = 6

__getattr__ = tables("block_isolated_resume", "EDGE_CASES", "ENVS", "FIXTURES")

# The refusal, planted away: every refusing case must then admit.
DEFECT = ("if not problems:", "if True:")

SEND_TOOL = "SendMessage"
WORKS_IN_RE = re.compile(r"(?<![\w-])Works-In-Lease:[ \t]*`?([A-Za-z0-9][A-Za-z0-9_.-]*)")
TREE_RE = re.compile(r"\.claude/worktrees/([A-Za-z0-9][A-Za-z0-9_.-]*)")
NEW_LEASE_RES = (
    re.compile(r"(?i)\bcut\s+(?:a\s+|another\s+)?(?:new\s+|fresh\s+|second\s+)?lease\b"),
    re.compile(r"\./run\.sh\s+worktree\s+lease(?![\w-])(?!\s+--reseed)"),
)
# Negation wording ahead of a lease line in the same sentence: "never cut a new lease", "do not run ./run.sh worktree lease".
NEGATION_RE = re.compile(r"(?i)\b(?:never|not|don't|no)\b")
SENTENCE_START_RE = re.compile(r"[.;!?\n][^.;!?\n]*$")

MESSAGE = (
    'BLOCKED: this SendMessage resumes %r, which was spawned with `isolation: "worktree"`; the harness\n'
    "confines it to its own tree (%s) and refuses its writes and git commands anywhere else.\n"
    "Refused:\n%s"
    "Resume it on work inside its own tree, or start a fresh writer without isolation for the other tree\n"
    "(an Agent call with no `isolation` field, carrying `Works-In-Lease: <id>` when it works in an existing lease).\n"
)


def _negated(text, start):
    head = text[:start]
    m = SENTENCE_START_RE.search(head)
    return bool(NEGATION_RE.search(head[m.start() :] if m else head))


def problems_of(message, own):
    out = []
    works_in = WORKS_IN_RE.search(message)
    if works_in:
        out.append(
            "`Works-In-Lease: %s` sends it into another lease tree" % works_in.group(1).rstrip(".")
        )
    trees = []
    for m in TREE_RE.finditer(message):
        tree = m.group(1).rstrip(".")
        if tree != own and tree not in trees:
            trees.append(tree)
    if trees:
        out.append(
            "it names .claude/worktrees/%s, and its own tree is %s" % (", ".join(trees), own)
        )
    for pattern in NEW_LEASE_RES:
        hit = next((m for m in pattern.finditer(message) if not _negated(message, m.start())), None)
        if hit:
            out.append("it asks for a new lease (%r), which it cannot use" % hit.group(0))
            break
    return out


def run(event):
    doc = event.doc
    if not isinstance(doc, dict) or doc.get("tool_name") != SEND_TOOL:
        return hookio.ALLOW
    raw = doc.get("tool_input")
    tool_input = raw if isinstance(raw, dict) else {}
    message = str(tool_input.get("message") or "")
    if not message.strip():
        return hookio.ALLOW
    try:
        syspath.on_sys_path(syspath.STOP_DIR)
        import wl_core as C
        import wl_spawntrack as ST

        to = ST.addressee(tool_input.get("to"))
        root = C.project_root(C.project_start({"cwd": str(doc.get("cwd") or event.cwd)}))
        row = ST.isolated_agents(root).get(to)
    except Exception as exc:
        event.warn(
            "block_isolated_resume: the isolation record was not read (%s: %s); the resume passes unexamined"
            % (type(exc).__name__, str(exc)[:160])
        )
        return hookio.ALLOW
    if not row or not row.get("isolated"):
        return hookio.ALLOW
    own = str(row.get("tree") or "").rstrip("/").rsplit("/", 1)[-1]
    problems = problems_of(message, own)
    if not problems:
        return hookio.ALLOW
    event.warn_raw(
        MESSAGE
        % (
            to,
            own or "agent-%s" % row["agent"],
            "".join("  %s\n" % p for p in problems),
        )
    )
    return hookio.DENY

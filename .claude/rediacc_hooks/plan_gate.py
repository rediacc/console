"""The plan gate (box L2 of agent/plans/PLAN-plan-per-pr-loop.md): which plans a console PR works, and whether its merge lights a plan group that still has open boxes.

THE MERGE RULE IS THE PLAN GROUP (merge groups R2, R6; operator rulings 2026-12-05 #9ad8fc32). Each `### Phase` heading of a live plan is a group, and its `[wire]` box is the step that switches the group's code on. `plan_merge_refusal` asks `rediacc_ci.quality.plan_groups.verdict`: a group lit at the head with an open box that the PR touches is refused, a shipped group the PR reopens is refused, and a dark group merges freely, so a plan may span PRs while each group lights in exactly one. `.ci/config/plan-groups.json` `mode` decides whether those rows refuse (`block`) or only print (`advisory`). No PR body line admits a merge (R7): the `Operational-Reason:` body line and the one-PR-per-plan read of merged PRs are gone. The open-box escape is the `operational-reason` PR label (operator ruling ASKED:2026-12-09T11:13Z, box LG1q of agent/plans/PLAN-local-load-github-feed.md), read from `gh pr view --json labels` by the two merge guards: it admits the `refused` and `shipped-reopened` rows, never a `shape` row or a verdict that cannot run, and only when OPERATIONAL_LEDGER holds a row giving that PR its reason (review f4b0e9f3.1); the label itself is the operator's to add (block_admin_merge arm 0).

THE LINK. A PR names its plans with `Plan: agent/plans/PLAN-<slug>.md` lines in its body (one line may list several, comma-separated). `.claude/hooks/post-bash/refresh_pr_body.py` writes the first line from the head of the plan queue (`agent/plans/QUEUE.md`, read by `queue`: its hand-ordered `## Promoted` list first, then the `## Generated` one `wl_planqueue` renders) on the first push that finds the body without one, and never rewrites it after that. Many plans are worked at once and the PR carries whatever has landed (operator ruling #48709b8c, 2026-12-05), so a body may name several plans, and a plan an earlier PR named may ride again. The link scopes the Stop hook and P-A1 (`pr_plan_set`, and `live_plan_set` in the development tree); it no longer decides the merge.

THE ONE BOX PARSER. Boxes are counted by `wl_planfile.plan_boxes` (the Stop hook's parser, which `check_plan_boxes.py` and `.ci/config/plan-boxes.json` also use), cross-checked against `wl_planfile.raw_box_counts`, its dumber line count: the larger open count wins, so a parser that stops seeing a box cannot turn an open plan into a finished one. A plan with no
boxes at all proves nothing and is refused rather than read as finished.

WHICH COPY OF THE PLAN. `rev` names the commit whose copy is judged (`git show <rev>:<path>`), which is what the merge lands; "" reads the working tree. A moved plan (a `Status: moved` stub with `Moved-To:`) is followed once.

FAILS CLOSED. A plan that does not exist or a parser that does not import is a problem with its reason, never a finished plan; in block mode a plan-group verdict that cannot run is a refusal.

THE PLAN SET. `pr_plan_set` closes the PR's plans over their unfinished prerequisites (operator ruling 7 of agent/plans/PLAN-stop-hook-one-plan-scope.md), and P-A1 and the Stop hook both read it, so the two count the same plans.

Used by `block_admin_merge` (every `gh pr merge` on the console PR) and `block_push_to_protected_branch` (the fast-forward fallback's last condition).
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import re

from rediacc_hooks import commit_policy, syspath

QUEUE_REL = "agent/plans/QUEUE.md"

# `Plan:` at the start of a body line, tolerating list, quote and bold markup before or around the label.
PLAN_LINE = re.compile(r"(?m)^[ \t>*_-]*Plan\*{0,2}:\*{0,2}[ \t]*(.*?)[ \t]*$")
PLAN_PATH = re.compile(r"^agent/plans/(?:_done/)?PLAN-[A-Za-z0-9._-]+\.md$")

# Machine-written blocks of a PR body. Their text is generated from other sources (worklist items, commit subjects), so a `Plan:` inside one is not the PR's own statement.
GENERATED_BLOCK = re.compile(r"(?ms)^<!-- ([a-z-]+):begin -->$.*?^<!-- \1:end -->$")

STATUS = re.compile(r"(?m)^\*{0,2}Status\*{0,2}:[ \t]*([A-Za-z-]+)")
MOVED_TO = re.compile(r"(?m)^Moved-To:[ \t]*(\S+)[ \t]*$")

STOP_DIR = pathlib.Path(__file__).resolve().parent.parent / "hooks" / "stop"


def queue(root: str) -> list[str]:
    """The queued plan paths, in order: the `## Promoted` entries first (hand-ordered, they win), then the `## Generated` ones. [] when the file is absent or the format module cannot load, which leaves a PR body without a `Plan:` line and the merge refused for it."""
    try:
        text = (pathlib.Path(root) / QUEUE_REL).read_text(encoding="utf-8")
        syspath.on_sys_path(STOP_DIR)
        import wl_planqueue
    except (OSError, ImportError):
        return []
    return wl_planqueue.ordered(text)


def queue_head(root: str) -> str:
    """The first queued plan that exists in the working tree (the first Promoted one when any exists), "" when none does."""
    for rel in queue(root):
        if (pathlib.Path(root) / rel).is_file():
            return rel
    return ""


def promoted(root: str) -> list[str]:
    """The `## Promoted` entries of agent/plans/QUEUE.md that exist in the working tree, in their hand order; [] when the file is absent or the format module cannot load. Every one with an open box is live work in the development tree (operator ruling #48709b8c, 2026-12-05: many plans are worked at once)."""
    try:
        text = (pathlib.Path(root) / QUEUE_REL).read_text(encoding="utf-8")
        syspath.on_sys_path(STOP_DIR)
        import wl_planqueue
    except (OSError, ImportError):
        return []
    rels, _generated = wl_planqueue.entries(text)
    return [rel for rel in dict.fromkeys(rels) if (pathlib.Path(root) / rel).is_file()]


def pushed_tip(root: str, branch: str) -> str:
    """The 40-hex tip of `branch` on origin (`git ls-remote origin refs/heads/<branch>`), "" when it cannot be read: no such branch, an unreachable origin, a missing git or unparseable output. The PR body is judged at the pushed head, so a writer that names a plan reads it here, never from the working tree."""
    if not branch:
        return ""
    out = commit_policy.git(["ls-remote", "origin", "refs/heads/%s" % branch], cwd=root)
    first = (out or "").split("\n", 1)[0].split("\t", 1)[0].strip()
    return first if re.fullmatch(r"[0-9a-f]{40}", first) else ""


def exists_at(root: str, rev: str, rel: str) -> bool:
    """True when `rel` is a file in commit `rev` (`git cat-file -e <rev>:<rel>`); False for an empty `rev` or a `rev` missing locally."""
    if not rev or not rel:
        return False
    return (
        commit_policy.git(["cat-file", "-e", "%s:%s" % (rev, rel)], cwd=root, lazy=True) is not None
    )


def queue_at(root: str, rev: str) -> list[str]:
    """`queue`, read from agent/plans/QUEUE.md at commit `rev` instead of the working tree; [] when `rev` is empty or the file or the format module cannot be read there."""
    if not rev:
        return []
    text = _read(root, QUEUE_REL, rev)
    if text is None:
        return []
    try:
        return _planqueue().ordered(text)
    except ImportError:
        return []


def queue_head_at(root: str, rev: str) -> str:
    """`queue_head` judged at commit `rev`: the first queued plan, in the queue at `rev`, that is a file at `rev`; "" when none is or `rev` is empty."""
    for rel in queue_at(root, rev):
        if exists_at(root, rev, rel):
            return rel
    return ""


def own_text(body: str) -> str:
    """The body with every generated block removed."""
    return GENERATED_BLOCK.sub("", body)


def body_plans(body: str) -> list[str]:
    """Every value the body's `Plan:` lines name, comma-separated values split, backticks dropped."""
    found = []
    for m in PLAN_LINE.finditer(own_text(body)):
        for raw in m.group(1).split(","):
            value = raw.strip().strip("`").strip()
            if value:
                found.append(value)
    return found


def with_plan_line(body: str, plan: str) -> str:
    """`body` with `Plan: <plan>` as its first line, unchanged when it already names a plan or `plan` is "": the write-once link. Further plans are named by hand, never appended by this writer."""
    if not plan or body_plans(body):
        return body
    return "Plan: %s\n\n%s" % (plan, body) if body.strip() else "Plan: %s\n" % plan


def _read(root: str, rel: str, rev: str) -> str | None:
    if rev:
        return commit_policy.git(["show", "%s:%s" % (rev, rel)], cwd=root, lazy=True)
    try:
        return (pathlib.Path(root) / rel).read_text(encoding="utf-8")
    # A non-UTF-8 file reads as absent, so callers fall back to defaults instead of crashing.
    except (OSError, UnicodeDecodeError):
        return None


def _planqueue():
    syspath.on_sys_path(STOP_DIR)
    import wl_planqueue

    return wl_planqueue


def settings_at(root: str, rev: str = ""):
    """(Settings, problems) of agent/plans/QUEUE.md's `## Settings` block at `rev` ("" = the working tree), parsed by `wl_planqueue.settings`, so the hook, the guards and CI read one switchboard through one parser. A file that does not exist is all defaults; one that exists but cannot be read is all defaults and a problem; a rev that cannot be read is all defaults and a problem; a parser that will not import is all defaults and a problem. Every default is the fail-safe one: effort `on`."""
    try:
        pq = _planqueue()
    except ImportError as exc:
        return _default_settings(), ["wl_planqueue could not import (%s)" % exc]
    text = _read(root, QUEUE_REL, rev)
    if text is None:
        if rev:
            return pq.Settings(), ["%s at %s is unreadable" % (QUEUE_REL, rev)]
        # `_read` also answers None for a file that exists but cannot be read (permissions, not UTF-8): defaults, with the problem said so callers that warn on problems do.
        if (pathlib.Path(root) / QUEUE_REL).exists():
            return pq.Settings(), ["%s is unreadable (not UTF-8 or not readable)" % QUEUE_REL]
        return pq.Settings(), []
    return pq.settings(text)


def _default_settings():
    """A stand-in carrying the fail-safe values when wl_planqueue cannot import."""
    import types

    return types.SimpleNamespace(
        effort="on",
        cadence=True,
        agent_hint=True,
        agent_pushback=True,
        judge="full",
        notes={},
    )


def _plan_text(root: str, rel: str, rev: str) -> tuple[str | None, str]:
    """(text, path actually read), following one `Moved-To:` stub."""
    text = _read(root, rel, rev)
    if text is None:
        return None, rel
    status = STATUS.search(text)
    moved = MOVED_TO.search(text)
    if status and status.group(1).lower() == "moved" and moved:
        target = moved.group(1)
        return _read(root, target, rev), target
    return text, rel


def open_boxes(root: str, rel: str, rev: str = "") -> tuple[int, int, str]:
    """(open, done, why-unreadable) for one plan. `why` is "" when the counts are real."""
    text, read = _plan_text(root, rel, rev)
    where = "%s at %s" % (read, rev) if rev else read
    if text is None:
        return 0, 0, "`%s` does not exist" % where
    try:
        syspath.on_sys_path(STOP_DIR)
        import wl_planfile

        parsed_open, parsed_done = wl_planfile.plan_boxes(text)
        raw_open, raw_done = wl_planfile.raw_box_counts(text)
    except Exception as exc:
        # Fail closed: a plan that cannot be verified is refused, never allowed.
        return 0, 0, "the plan parser could not run (%s: %s)" % (type(exc).__name__, exc)
    opened = max(len(parsed_open), raw_open)
    done = max(len(parsed_done), raw_done)
    if opened + done == 0:
        return 0, 0, "`%s` has no boxes, so nothing proves it finished" % where
    return opened, done, ""


def _plandeps():
    syspath.on_sys_path(STOP_DIR)
    import wl_plandeps

    return wl_plandeps


def pr_plan_set(root: str, body: str | None, rev: str = "") -> tuple[tuple[str, ...], list[str]]:
    """(plans, problems): the plans a PR works (operator ruling 7 of agent/plans/PLAN-stop-hook-one-plan-scope.md, 2026-10-03).

    The body's own `Plan:` plans (every one it names), or `queue_head(root)` when the body names none or is None, closed over every UNFINISHED plan they depend on, transitively, through `Depends-On:` edges and task refs (`wl_plandeps.Graph`, resolved at plan level). A prerequisite is finished when its Status is finished (`Graph.is_complete`) or every box is ticked (`open_boxes` at `rev`); a held one is not finished, so it stays in. The tuple is ordered prerequisites first (a deepest-first walk), so its first member is the plan to work first.

    `problems` names every cycle and every dependency that does not resolve to a live or finished plan (dangling, withdrawn, ambiguous), each with the depending plan's path, and the graph not loading at all. Each reader fails closed on a problem: the hook reports it and P-A1 refuses on it. The Stop hook (`wl_prscope.loop_state`) and P-A1 (`check_plan_implementation.clock_scope`) both call this, so the two count the same set.

    The dependency graph is read from the working tree; box completeness is read at `rev`.
    """
    problems: list[str] = []
    own: list[str] = []
    for rel in body_plans(body) if isinstance(body, str) else []:
        if not PLAN_PATH.match(rel) or os.path.isabs(rel) or ".." in rel.split("/"):
            problems.append("the `Plan:` line names `%s`, not agent/plans/PLAN-<slug>.md" % rel)
        elif rel not in own:
            own.append(rel)
    if not own and not problems:
        head = queue_head(root)
        if head:
            own.append(head)
    if not own:
        return (), problems
    try:
        deps = _plandeps()
        graph = deps.Graph.load(root)
    except Exception as exc:
        problems.append(
            "the plan dependency graph could not load (%s: %s)" % (type(exc).__name__, exc)
        )
        return tuple(own), problems

    def walk_from(rel: str) -> str:
        # A moved stub is walked from the plan it points at.
        target = graph.resolve(rel.rsplit("/", 1)[-1])
        if target.state in (deps.LIVE, deps.COMPLETE) and target.rel in graph.plans:
            return target.rel
        return rel

    def finished(rel: str) -> bool:
        opened, _done, why = open_boxes(root, rel, rev)
        return not why and opened == 0

    order: list[str] = []
    done: set[str] = set()

    def visit(rel: str, stack: list[str]) -> None:
        node = walk_from(rel)
        for edge in graph.edges(node):
            target = graph.resolve(str(edge))
            if target.state == deps.COMPLETE:
                continue
            if target.state != deps.LIVE:
                problems.append(
                    "`%s` depends on `%s`, which is %s: %s"
                    % (node, edge, target.state, target.detail)
                )
                continue
            if target.rel == node:
                continue
            if target.rel in stack:
                # Reported even when a member is ticked: the headers themselves are circular.
                loop = [*stack[stack.index(target.rel) :], target.rel]
                problems.append("a dependency cycle: %s" % " -> ".join(loop))
                continue
            if finished(target.rel):
                continue
            if target.rel not in done:
                visit(target.rel, [*stack, target.rel])
        if node not in done:
            done.add(node)
            order.append(rel if rel in own else node)

    for rel in own:
        if walk_from(rel) not in done:
            visit(rel, [walk_from(rel)])
    return tuple(order), problems


def live_plan_set(
    root: str, body: str | None, rev: str = ""
) -> tuple[tuple[str, ...], list[str], tuple[str, ...]]:
    """(plans, problems, own): the plans the development tree works at once (operator ruling #48709b8c, 2026-12-05). `own` is the PR body's `Plan:` plans (the queue head when the body names none) followed by every `promoted` plan with an open box; `plans` is `pr_plan_set` over all of them, so each unfinished prerequisite joins too, prerequisites first. The merge gate reads neither: `plan_merge_refusal` judges plan groups."""
    own: list[str] = []
    for rel in body_plans(body) if isinstance(body, str) else []:
        if rel not in own:
            own.append(rel)
    if not own:
        head = queue_head(root)
        if head:
            own.append(head)
    for rel in promoted(root):
        opened, _done, why = open_boxes(root, rel, rev)
        if rel not in own and not why and opened > 0:
            own.append(rel)
    if not own:
        return (), [], ()
    plans, problems = pr_plan_set(root, "Plan: %s" % ", ".join(own), rev)
    return plans, problems, tuple(own)


def _base(rel: str) -> str:
    return str(rel).rsplit("/", 1)[-1]


# WRITER-STARTABLE (#faedaaf9). A box only the lead or the operator can do (a production query, a deploy, an operator's own walk, a commit in a sibling repo outside the console PR) names that in its first words, `T4 Lead: ...` / `Operator: ...`, or anywhere as `lead-only` / `operator-only`; a plan whose remaining work is all of that kind says so once in its header, `Writers: none -- <reason>`. `writer_startable` reads both, so a plan whose open boxes are all of that kind starts no writer.
# THE BRACKET TAGS COUNT TOO (agent/plans/PLAN-idle-writer-capacity.md D1-D2): a box tagged `[live]`, `[operator window]`, `[hostinger rollout]`, `[fleet]` and the like, or waiting for the merge (`post-merge` in its tag, or a `Depends on:` clause naming a merge), is no writer's either. The tag grammar is `wl_boxready`'s, read here rather than copied. An untagged box stays startable, so an older plan with code boxes and no tags is still counted and picked.
_LEAD_BOX = re.compile(
    r"^\s*[-*+]\s+\[[ ?>]\]\s+(?:\*\*)?(?:\S+\s+)?(?:lead|operator):|\b(?:lead|operator)-only\b",
    re.IGNORECASE,
)
_OPEN_BOX = re.compile(r"^\s*[-*+]\s+\[[ ?>]\]\s+\S")


def _boxready():
    syspath.on_sys_path(STOP_DIR)
    import wl_boxready

    return wl_boxready


def writer_startable(text: str) -> bool:
    """Whether a writer can do any open box of this plan text before the merge: False under a `Writers: none` header, or when every open box is marked lead- or operator-only, carries a non-writer tag, or waits for the merge."""
    br = _boxready()
    if br.WRITERS_NONE_RE.search(text or ""):
        return False
    opened = [ln for ln in (text or "").splitlines() if _OPEN_BOX.match(ln)]
    return any(not _LEAD_BOX.search(ln) and br.startable(ln) for ln in opened)


# The branch a console PR merges into; the plan-group verdict is judged between its merge base with the head and the head (merge groups D3).
MERGE_BASE_REF = "origin/main"
# The gate's switch: `mode` is `advisory` (the rows print, nothing is refused) or `block` (the rows refuse). Read here as plain JSON so the mode is known even when the gate module cannot be imported.
GROUPS_CONFIG_REL = ".ci/config/plan-groups.json"
GROUPS_MODES = ("advisory", "block")
# The verdict rows that refuse a merge in block mode: a lit group with an open box the PR touches, and a shipped group the PR reopens (R2, R6).
BLOCK_KINDS = ("refused", "shipped-reopened")
# A plan first seen on or after the shape date that breaks the plan shape refuses in every mode (operator addition 2026-12-05).
EVERY_MODE_KINDS = ("shape",)
# How many advisory rows the stderr notice quotes before it points at the CLI for the rest.
ADVISORY_SHOW = 5
# The PR label that admits the BLOCK_KINDS rows (operator ruling ASKED:2026-12-09T11:13Z), only beside a row of OPERATIONAL_LEDGER giving that PR its reason (review f4b0e9f3.1).
OPERATIONAL_LABEL = "operational-reason"
OPERATIONAL_LEDGER = "agent/ledgers/operational-reasons.jsonl"


def operational_label(labels) -> bool | None:
    """True when `labels` (the `labels` field of `gh pr view --json labels`: a list of `{"name": ...}` objects, or of plain names) carries OPERATIONAL_LABEL, False when it does not, None when `labels` is not a list (an unreadable answer)."""
    if not isinstance(labels, list):
        return None
    names = {
        (str(x.get("name") or "") if isinstance(x, dict) else str(x)).strip().lower()
        for x in labels
    }
    return OPERATIONAL_LABEL in names


def _config_at(root: str, ref: str, absent_ok: bool) -> tuple[dict | None, str]:
    """(config, "") from GROUPS_CONFIG_REL at commit `ref`, (None, "") when the file is absent there and `absent_ok`, else (None, why)."""
    import json

    if not commit_policy.git(["rev-parse", "--verify", "--quiet", "%s^{commit}" % ref], cwd=root):
        return None, "%s is not a commit" % ref
    # `ls-tree`, not `cat-file`: it answers "" for an absent path and None for a git error, which `cat-file` folds into one falsy value.
    listed = commit_policy.git(
        ["ls-tree", "--name-only", ref, "--", GROUPS_CONFIG_REL], cwd=root, lazy=True
    )
    if listed is None:
        return None, "git could not list %s at %s" % (GROUPS_CONFIG_REL, ref)
    if not listed:
        return None, ("" if absent_ok else "%s is absent at %s" % (GROUPS_CONFIG_REL, ref))
    text = commit_policy.git(["show", "%s:%s" % (ref, GROUPS_CONFIG_REL)], cwd=root, lazy=True)
    try:
        cfg = json.loads(text or "")
        mode, wiring = cfg.get("mode"), cfg.get("wiring")
    except (ValueError, AttributeError) as exc:
        return None, "%s at %s is unreadable (%s)" % (GROUPS_CONFIG_REL, ref, type(exc).__name__)
    if mode not in GROUPS_MODES:
        return None, "%s at %s names mode %r, not one of %s" % (
            GROUPS_CONFIG_REL,
            ref,
            mode,
            ", ".join(GROUPS_MODES),
        )
    if (
        not isinstance(wiring, list)
        or not wiring
        or not all(isinstance(w, str) and w for w in wiring)
    ):
        return None, "%s at %s: wiring is not a non-empty list of path globs" % (
            GROUPS_CONFIG_REL,
            ref,
        )
    return {"mode": mode, "wiring": wiring}, ""


def groups_config(root: str, rev: str = "") -> tuple[dict | None, str]:
    """({"mode", "wiring"}, "") read at the two commits the verdict judges, or (None, why) when either cannot be read.

    The working tree is never read: a merge gate that took the config from the checkout, or from the PR head alone, would let a PR commit `"mode": "advisory"` (or a shorter `wiring`) and judge itself under it. The config is read at MERGE_BASE_REF and at `rev` ("" reads HEAD), and the stricter reading wins: `block` at either is block mode, and `wiring` is the union of both lists, so a PR can neither loosen the base's mode nor darken a group by dropping a wiring file, while a PR that switches to block or adds a wiring file is judged under it at once. A ref that does not resolve, or a file that is not JSON, names no known mode or carries no wiring at either, is a why (fail closed). The one absence admitted is the base lacking the file, which is the PR that introduces it; the head lacking it is a why.
    """
    base_cfg, why = _config_at(root, MERGE_BASE_REF, absent_ok=True)
    if why:
        return None, why
    head_cfg, why = _config_at(root, rev or "HEAD", absent_ok=False)
    if why or head_cfg is None:
        return None, why
    sides = [c for c in (base_cfg, head_cfg) if c]
    mode = "block" if any(c["mode"] == "block" for c in sides) else "advisory"
    wiring: list[str] = []
    for c in sides:
        wiring.extend(w for w in c["wiring"] if w not in wiring)
    return {"mode": mode, "wiring": wiring}, ""


def _advise(text: str) -> None:
    import sys

    print("plan groups (advisory, refuses nothing): %s" % text, file=sys.stderr)


def _pr_number(value) -> str:
    """The PR number `value` spells (`7`, `"7"`, `"#7"`), as a digit string, or "" for anything else."""
    text = str(value).strip().lstrip("#") if isinstance(value, int | str) else ""
    return text if text.isdigit() else ""


def _ledger_texts(root: str, rev: str) -> list[str]:
    """The OPERATIONAL_LEDGER text the judged revision carries: the file at `rev` alone when one is named, so a row only this checkout holds never admits a revision that does not carry it (review 74d24f08.1); with no `rev`, the working tree's copy and HEAD's, each that exists."""
    out = []
    if not rev:
        with contextlib.suppress(OSError, UnicodeDecodeError):
            out.append((pathlib.Path(root) / OPERATIONAL_LEDGER).read_text(encoding="utf-8"))
    committed = commit_policy.git(
        ["show", "%s:%s" % (rev or "HEAD", OPERATIONAL_LEDGER)], cwd=root, lazy=True
    )
    if committed:
        out.append(committed)
    return out


def operational_reason_row(root: str, pr, rev: str = "") -> dict | None:
    """The OPERATIONAL_LEDGER row that gives PR `pr` its reason: a JSON object whose `pr` names that number and whose `reason` is a non-empty string, read at `rev` when one is named, else from the working tree and HEAD (`_ledger_texts`). None when there is none, or when `pr` names no number (review f4b0e9f3.1)."""
    want = _pr_number(pr)
    if not want:
        return None
    for text in _ledger_texts(root, rev):
        for line in text.splitlines():
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if (
                isinstance(row, dict)
                and _pr_number(row.get("pr")) == want
                and isinstance(row.get("reason"), str)
                and row["reason"].strip()
            ):
                return row
    return None


def plan_merge_refusal(root: str, labels=None, rev: str = "", pr=None) -> str:
    """ "" when the PR may merge on its plans, else the reason it may not, naming every refusing group.

    THE RULE IS THE PLAN GROUP (merge groups R2, R6; operator rulings 2026-12-05 #9ad8fc32). `rediacc_ci.quality.plan_groups.verdict` judges every live plan's groups between the merge base of MERGE_BASE_REF and `rev` ("" reads HEAD) under `root`. A group lit at `rev` with an open box that the PR touches is `refused`, a group that shipped lit and complete and that the PR reopens is `shipped-reopened`, and a dark group merges freely, so a half-built feature rides a PR as long as nothing switches it on. No body line admits a merge (R7).

    THE LABEL (operator ruling ASKED:2026-12-09T11:13Z). `labels` is the PR's `labels` field from `gh pr view --json labels`. The `operational-reason` label admits the `refused` and `shipped-reopened` rows only when OPERATIONAL_LEDGER holds a row with a reason for PR `pr` (`operational_reason_row`, review f4b0e9f3.1: CLAUDE.md pr.merge-condition makes the reason a row there); without one, or with no `pr` to match, the rows refuse and the refusal names the missing row. A `shape` row and every fail-closed reason refuse with or without it. Labels that are not a list could not be read, and refuse whenever a row needs the label.

    THE MODE DECIDES (operator decision 2026-12-05). In `block` mode the refused and shipped-reopened rows refuse, and a gate module that does not import, a revision that does not resolve, a tree with no live plan, an unreadable wiring file or any other exception the verdict raises is a refusal with its reason (fail closed). In `advisory` mode those rows and errors print to stderr and nothing is refused. A `shape` row refuses in both modes. The mode and the wiring are read at MERGE_BASE_REF and `rev`, never the working tree: `block` at either wins and the wiring is their union (`groups_config`). A mode that cannot be read at either refuses: without it the gate cannot tell which reading applies.
    """
    config, why = groups_config(root, rev)
    if config is None:
        return "the plan-group mode cannot be read: %s; the merge gate fails closed" % why
    block = config["mode"] == "block"
    try:
        groups = syspath.import_from_ci("rediacc_ci.quality.plan_groups")
    except (ImportError, SystemExit) as exc:
        text = (
            "the plan-group gate (rediacc_ci.quality.plan_groups) could not be imported (%s), so the merge cannot be judged"
            % (str(exc)[:160] or type(exc).__name__)
        )
        if block:
            return text
        _advise(text)
        return ""
    try:
        verdict = groups.verdict(MERGE_BASE_REF, rev or "HEAD", root, config=config)
    except groups.CannotRunError as exc:
        text = "the plan groups cannot be judged: %s" % exc
    except Exception as exc:
        # Any failure of the verdict, not only the read errors it names, is a refusal in block mode and a notice in advisory mode; nothing escapes the merge guard as an exception.
        text = "the plan groups could not be read (%s: %s), so the merge cannot be judged" % (
            type(exc).__name__,
            str(exc)[:200],
        )
    else:
        text = ""
    if text:
        if block:
            return text
        _advise(text)
        return ""
    rows = verdict.of(*(BLOCK_KINDS + EVERY_MODE_KINDS if block else EVERY_MODE_KINDS))
    if not block:
        quiet = verdict.of(*BLOCK_KINDS)
        if quiet:
            _advise(
                "%d row(s) would refuse in block mode, e.g. %s; every row: `npm run check:ci-plan-groups`"
                % (len(quiet), " | ".join(r.line() for r in quiet[:ADVISORY_SHOW]))
            )
    if not rows:
        return ""
    listed = " | ".join(row.line() for row in rows)
    if not any(row.kind in EVERY_MODE_KINDS for row in rows):
        labelled = operational_label(labels)
        if labelled:
            if operational_reason_row(root, pr, rev) is not None:
                _note_label(len(rows), listed)
                return ""
            return (
                "%d plan group row(s) refuse the merge: the PR carries the `%s` label, but %s has no row giving PR #%s its reason, and the label admits nothing without one. Missing row: "
                '{"pr": %s, "reason": "<why the merge goes with the group open>"}: %s'
                % (
                    len(rows),
                    OPERATIONAL_LABEL,
                    OPERATIONAL_LEDGER,
                    _pr_number(pr) or "<unknown>",
                    _pr_number(pr) or "<number>",
                    listed,
                )
            )
        if labelled is None:
            return (
                "%d plan group row(s) refuse the merge and the PR's labels could not be read, so the `%s` label cannot admit them: %s"
                % (len(rows), OPERATIONAL_LABEL, listed)
            )
    return (
        "%d plan group row(s) refuse the merge in %s mode (new work goes in a new phase; a half-built group stays dark; the `%s` label admits a refused or reopened group, never a shape row): %s"
        % (len(rows), config["mode"], OPERATIONAL_LABEL, listed)
    )


def _note_label(count: int, listed: str) -> None:
    import sys

    print(
        "plan groups: the `%s` label admits %d row(s); its reason belongs in %s: %s"
        % (OPERATIONAL_LABEL, count, OPERATIONAL_LEDGER, listed),
        file=sys.stderr,
    )


__all__ = [
    "OPERATIONAL_LABEL",
    "OPERATIONAL_LEDGER",
    "QUEUE_REL",
    "body_plans",
    "exists_at",
    "live_plan_set",
    "open_boxes",
    "operational_label",
    "operational_reason_row",
    "plan_merge_refusal",
    "pr_plan_set",
    "promoted",
    "pushed_tip",
    "queue",
    "queue_at",
    "queue_head",
    "queue_head_at",
    "settings_at",
    "with_plan_line",
    "writer_startable",
]

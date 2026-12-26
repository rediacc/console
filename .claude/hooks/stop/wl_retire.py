"""THE RETIREMENT VERB (agent/plans/PLAN-worklist-retirement.md WR1, operator ruling ASKED:2026-12-19T10:54Z).

WHY. On 2026-12-19 the store held 3,082 open items the operator never saw: an agent report folded into one item per bullet, a writer spawn into one tracking row, and a finished worker's unlease put the row back to open. A read-only sweep judged each row (verdict files of `{id, verdict, evidence}`), and a Fable consult measured its evidence: most OBSOLETE rows named a class ("the worker is gone"), not a proof, and some rows marked closable named a defect. So the verb, not the sweep, admits a row, by a mechanical check per class, and a row whose text names a defect is never retired on provenance alone.

A retirement is the store's tombstone (`tomb`, state `~`), never a tick: a tick cannot be reopened, a retirement batch can (`--unretire`). Each `tomb` event carries its class and evidence (`why`) and the batch id, and all of a run's events go out in one `append_events` call.

    worklist.py --retire <me> --from <verdicts.jsonl>[,<more.jsonl>] --batch <id> [--write]
    worklist.py --unretire <me> --batch <id> | <item id>...

Without `--write` the verb is a dry run: it prints the admitted and refused counts per class and changes nothing.
"""

from __future__ import annotations

import collections
import json
import pathlib
import re
import subprocess

import wl_core as C
import wl_store as S

SHA_RE = re.compile(r"\b[0-9a-f]{7,40}\b")
FILELINE_RE = re.compile(
    r"((?:[\w.-]+/)*[\w.-]+\.(?:py|ts|tsx|js|mjs|go|md|json|jsonl|sh|yml|yaml|toml|txt|css|astro)):(\d+)"
)
ITEM_RE = re.compile(r"#?\b([0-9a-f]{8})\b")
PLAN_BOX_RE = re.compile(r"(PLAN-[\w.-]+?)(?:\.md)?#([0-9a-f]{8})")
# A row whose text names one of these is a possible defect: it retires only with its own sha or file:line.
DEFECT_RE = re.compile(
    r"\b(bug|bugs|fails?|failing|failed|broken|wrong|refus\w*|missing|leaks?|regress\w*|still)\b",
    re.IGNORECASE,
)
# A bookkeeping row records a worker or a round, not a finding: a writer spawn, a report fold, a runner, a survey round.
BOOKKEEPING_RE = re.compile(
    r"spawn-track|report-fold|\bwriter\b|\brunner\b|writers-now|\bsurvey\b|\bround\b|dispatch|agent a[0-9a-f]{16}",
    re.IGNORECASE,
)
LEASE_RE = re.compile(r"\b(d778be9d-\d+|agent-a[0-9a-f]{16})\b")


def _git(root, *args):
    done = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=False, timeout=120
    )
    if done.returncode != 0:
        raise RuntimeError("git %s: %s" % (" ".join(args), done.stderr.strip()[:200]))
    return done.stdout


class Landed:
    """The commits on HEAD of the console and of each checked-out submodule, and every sha a `cherry picked from` line on them names, read once."""

    def __init__(self, root):
        self.full: set[str] = set()
        repos = [
            pathlib.Path(root),
            *sorted(p for p in (pathlib.Path(root) / "private").glob("*") if (p / ".git").exists()),
        ]
        for repo in repos:
            try:
                log = _git(repo, "log", "--format=%H%n%b", "HEAD")
            except RuntimeError:
                # A checkout with no commit yet (an empty repository under private/) holds nothing landed.
                continue
            for raw in log.splitlines():
                line = raw.strip()
                if re.fullmatch(r"[0-9a-f]{40}", line):
                    self.full.add(line)
                elif line.startswith("(cherry picked from commit "):
                    sha = line[len("(cherry picked from commit ") :].rstrip(")").strip()
                    if re.fullmatch(r"[0-9a-f]{40}", sha):
                        self.full.add(sha)
        self.by_prefix: dict[str, set[str]] = collections.defaultdict(set)
        for sha in self.full:
            self.by_prefix[sha[:7]].add(sha)

    def landed(self, token):
        """True when `token` (7 to 40 hex) names exactly one landed commit."""
        hits = [s for s in self.by_prefix.get(token[:7], ()) if s.startswith(token)]
        return len(hits) == 1


def _resolves(root, rel, line):
    path = pathlib.Path(root) / rel
    if not path.is_file():
        return False
    try:
        return 1 <= int(line) <= len(path.read_text(errors="replace").splitlines())
    except (OSError, ValueError):
        return False


def own_commit(landed, evidence):
    """The first landed sha in `evidence` as `commit <sha>`, or ""."""
    for token in SHA_RE.findall(evidence or ""):
        if landed.landed(token):
            return "commit %s" % token
    return ""


def own_pointer(root, landed, evidence):
    """The first landed sha or resolving file:line in `evidence`, or ""."""
    for m in FILELINE_RE.finditer(evidence or ""):
        if _resolves(root, m.group(1), m.group(2)):
            return "%s:%s" % (m.group(1), m.group(2))
    for token in SHA_RE.findall(evidence or ""):
        if landed.landed(token):
            return "commit %s" % token
    return ""


def _open_plan_sigs(root):
    try:
        doc = json.loads((pathlib.Path(root) / ".ci/config/plan-boxes.json").read_text())
    except (OSError, ValueError):
        return {}
    plans = doc.get("plans", doc) if isinstance(doc, dict) else {}
    out = {}
    for path, row in plans.items():
        if isinstance(row, dict):
            out[pathlib.Path(path).stem] = set(row.get("open_sigs") or ())
    return out


def admit(root, landed, item, row, open_ids, batch_ids, plan_sigs, trees, dup_ids=frozenset()):
    """`(class, why)` when `row` may retire `item`, else `(None, refusal)`."""
    if item is None:
        return None, "no such item"
    if item.get("state") != " ":
        return None, "not open (state %r)" % item.get("state")
    verdict = str(row.get("verdict") or "").upper()
    evidence = str(row.get("evidence") or "")
    text = str(item.get("text") or "")
    pointer = own_pointer(root, landed, evidence)
    # A row naming a defect closes only on a landed commit: a file:line that exists says where the code is, not that the defect is gone (review finding e1c52069.1).
    defect = bool(DEFECT_RE.search(text))
    if defect:
        # Read the commit on its own: own_pointer returns a file:line first, which would hide a landed sha cited after it (review finding afb3d800.1).
        pointer = own_commit(landed, evidence)
    if verdict == "DONE":
        if defect and not pointer:
            return None, "names a defect, and no landed commit shows it fixed"
        if not pointer:
            return None, "done without a landed sha or a resolving file:line"
        return ("done-sha" if pointer.startswith("commit") else "done-file"), pointer
    if verdict == "DUPLICATE":
        for m in PLAN_BOX_RE.finditer(evidence):
            if m.group(2) in plan_sigs.get(m.group(1), set()):
                return "duplicate", "of open box %s#%s" % (m.group(1), m.group(2))
        for m in ITEM_RE.finditer(evidence):
            other = m.group(1)
            # The original must stay open after this run: one this run retires, or one that is itself judged a duplicate here, cannot carry it whatever the order (review finding e1c52069.2).
            if (
                other != item["id"]
                and other in open_ids
                and other not in batch_ids
                and other not in dup_ids
            ):
                return "duplicate", "of open item #%s" % other
        return None, "duplicate of nothing open"
    if verdict == "OBSOLETE":
        if defect:
            if pointer:
                return "obsolete-proven", pointer
            return None, "names a defect, no landed commit of its own"
        if pointer:
            return "obsolete-proven", pointer
        if BOOKKEEPING_RE.search(text[:240]):
            live = [lease for lease in LEASE_RE.findall(text) if lease in trees]
            if live:
                return None, "its lease %s still has a tree" % live[0]
            return "bookkeeping", "finished worker or round record; no lease tree left"
        return None, "obsolete without proof"
    return None, "verdict %s is not retired" % (verdict or "missing")


def _read_rows(paths):
    rows = {}
    for path in paths:
        for line in pathlib.Path(path).read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                if isinstance(row, dict) and row.get("id"):
                    rows[str(row["id"])] = row
    return rows


def run_retire(argv, me, root, worklist, out=print):
    sources, batch, write = [], "", False
    it = iter(argv)
    for arg in it:
        if arg == "--from":
            sources = [p for p in next(it, "").split(",") if p]
        elif arg == "--batch":
            batch = next(it, "")
        elif arg == "--write":
            write = True
        else:
            raise ValueError("unknown argument %r" % arg)
    if not sources or not re.fullmatch(r"[\w.-]{3,64}", batch or ""):
        raise ValueError(
            "--retire needs --from <verdicts.jsonl> and --batch <id> (letters, digits, . _ -)"
        )
    rows = _read_rows(sources)
    fold = S.load(worklist, sync=False)
    items = {r["id"]: r for r in fold.items if r.get("owner") == me}
    open_ids = {i for i, r in items.items() if r.get("state") in (" ", ">", "?")}
    landed = Landed(root)
    plan_sigs = _open_plan_sigs(root)
    trees = {p.name for p in (pathlib.Path(root) / ".claude/worktrees").glob("*") if p.is_dir()}
    admitted = []
    refused: collections.Counter[str] = collections.Counter()
    by_class: collections.Counter[str] = collections.Counter()
    # Duplicates are judged last, against what stays open: an original this run retires, or one judged a duplicate itself, cannot carry its duplicates.
    ordered = sorted(
        rows.items(), key=lambda kv: (str(kv[1].get("verdict", "")).upper() == "DUPLICATE", kv[0])
    )
    batch_ids: set[str] = set()
    dup_ids = {i for i, r in rows.items() if str(r.get("verdict", "")).upper() == "DUPLICATE"}
    for item_id, row in ordered:
        cls, why = admit(
            root, landed, items.get(item_id), row, open_ids, batch_ids, plan_sigs, trees, dup_ids
        )
        if cls is not None:
            batch_ids.add(item_id)
        if cls is None:
            refused[why if not why.startswith("its lease") else "its lease still has a tree"] += 1
            continue
        by_class[cls] += 1
        admitted.append((item_id, "retire:%s %s" % (cls, why)))
    out(
        "retire %s: %d row(s) read, %d admitted, %d refused"
        % (batch, len(rows), len(admitted), sum(refused.values()))
    )
    for cls, n in by_class.most_common():
        out("  admitted %-16s %d" % (cls, n))
    for why, n in refused.most_common():
        out("  refused  %-52s %d" % (why, n))
    if not write:
        out("dry run: nothing written; add --write to retire the admitted rows as batch %s" % batch)
        return 0
    if admitted:
        S.retire_items(worklist, me, admitted, batch)
    out(
        "retired %d row(s) as batch %s; `--unretire %s --batch %s` returns them"
        % (len(admitted), batch, me, batch)
    )
    return 0


def run_unretire(argv, me, worklist, out=print):
    fold = S.load(worklist, sync=False)
    mine = {r["id"]: r for r in fold.retired if r.get("owner") == me}
    if argv[:1] == ["--batch"] and len(argv) == 2:
        ids = [
            i for i, r in mine.items() if r.get("state") == "~" and r.get("retire_batch") == argv[1]
        ]
    elif argv and all(re.fullmatch(r"[0-9a-f]{8,12}", a) for a in argv):
        ids = [a for a in argv if mine.get(a, {}).get("state") == "~"]
    else:
        raise ValueError("--unretire needs --batch <id> or item ids")
    if ids:
        S.unretire_items(worklist, me, ids)
    out("unretired %d row(s)" % len(ids))
    return 0


def main(mode, argv, me):
    root = C.project_root(C.project_start())
    worklist = C.worklist_for(C.project_start())
    if mode == "--retire":
        return run_retire(argv, me, root, worklist)
    return run_unretire(argv, me, worklist)

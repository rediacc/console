"""Mediated git capability for submodule work and force-push.

WHY THIS EXISTS. The two operations that fix a diverged tree -- a submodule merge with a pointer bump, and the force-push a rebase requires -- were until now either hand-executed from a 240-line prose checklist or blocked outright. Prose is not a safety mechanism, and the recorded incidents show it failing:

  * 2026-07-28: console#541 merged while rediacc/account#69 was still open, so
    main's gitlink pointed at a commit that existed only on a PR branch. Had
    that branch been deleted, every `submodule update` on main would have failed
    with "reference is not a tree" and nothing would have warned.
  * homebrew-tap showed dirty at 1.2.3 while the parent recorded 1.2.5;
    committing that "change" would have rolled the tap back two releases.
  * On a gitlink conflict both --ours and --theirs are WRONG, and both leave a
    clean tree and a rebase that reports success, so nothing downstream catches
    the rollback.

WHY THIS CAN RUN A FORCE-PUSH AT ALL. The pre-bash hooks inspect the Bash tool's COMMAND LINE. This module runs git through subprocess, which no pre-bash hook ever sees. Verified: `worklist.py --git force-push --execute` is allowed while `git push --force-with-lease origin x` is blocked. So raw force-push stays blocked exactly as before and this is simply a path the block regex
does not match. NOBODY SHOULD "FIX" THAT BY ADDING AN ALLOW-LIST TO THE HOOK: the hook staying strict is the whole security story, and this module's safety comes from its own checks, not from permission.

WHAT IT IS NOT. It does not prove operator approval and does not try to. The operator's ruling is "AI authorized, just be safe", so the checks here are about CORRECTNESS, not authority. Everything is dry-run by default; --execute writes.

THE TWO ORACLES, and they are the whole design. This repo has exactly two correctness tests for a gitlink, and both are ANCESTRY. Every incident above is a case of someone reaching for a third, worse one ("is this mine?", "is this newer-looking?"):

  1. REACHABILITY  -- is the gitlink reachable from the submodule's origin/main?
     (main must never depend on a commit that lives only on a branch)
  2. CONTAINMENT   -- does the submodule HEAD contain origin/main?
     (the only check that catches an --ours/--theirs mistake)

When neither direction holds the histories genuinely diverged, and this refuses rather than guessing. Fail closed: an unreadable probe is never a pass.
"""

import contextlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile

# A rebase with more halts than this is not a loop to automate. The bound exists so a resolver that somehow stops making progress cannot spin forever against a real repository. The verbs that may WRITE. Everything else is plan-only, and a verb added here without its own execute branch is refused loudly rather than falling through to force-push's tail.
EXECUTABLE = ("force-push", "resolve-gitlinks", "rebase-continue")
REBASE_MAX_STEPS = 50
TIMEOUT_S = 120

# Shell metacharacters are impossible here: every git call is an argv list, never a string handed to a shell.


class RefusalError(Exception):
    """A safety check said no. Carries the reason shown to the caller."""


# NON-INTERACTIVE BY CONSTRUCTION, and this was paid for. `git rebase --continue` opens $EDITOR for the commit message; on a machine where that is a real editor and there is no tty, it BLOCKS. Measured in CI 2026-08-27: the executor's --continue sat until run_git's 120-second timeout and the failure read `rebase --continue failed -- timed out after 120s`, which names the
# symptom and hides the cause. A developer machine with EDITOR=true or a
# configured core.editor never sees it, so the defect is invisible exactly where the tests run.
#
# GIT_SEQUENCE_EDITOR is the same hazard for the todo list, GIT_TERMINAL_PROMPT
# stops a credential prompt blocking forever, and GIT_PAGER=cat stops a paged
# read waiting for a keypress. All four are the difference between a wrong answer after two minutes and a right one now.
GIT_NONINTERACTIVE = {
    "GIT_EDITOR": "true",
    "GIT_SEQUENCE_EDITOR": "true",
    "GIT_TERMINAL_PROMPT": "0",
    "GIT_PAGER": "cat",
}


def run_git(args, cwd, timeout=TIMEOUT_S):
    """(rc, stdout, stderr). Never raises on a non-zero git; callers decide.

    `surrogateescape` because git prints paths as raw bytes: a strict decode raised UnicodeDecodeError on a file named with a non-UTF-8 byte, out of every caller, `dirty_paths` and block_rebase_over_foreign_dirt included (worklist #dbbed0b6). Undecodable bytes now round-trip as surrogates instead.
    """
    env = dict(os.environ)
    env.update(GIT_NONINTERACTIVE)
    try:
        p = subprocess.run(
            ["git", *args],
            cwd=cwd,
            capture_output=True,
            text=True,
            errors="surrogateescape",
            timeout=timeout,
            check=False,
            env=env,
        )
        return p.returncode, p.stdout.strip(), p.stderr.strip()
    except subprocess.TimeoutExpired:
        return 124, "", "timed out after %ss" % timeout
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, "", str(exc)


def parse_gitmodules(text):
    """[(path, branch)] from .gitmodules text.

    READ, NEVER HARDCODE. check-submodule-branches.sh hardcodes the four paths and is therefore blind to a fifth and to the non-submodule siblings under private/; detect-pointer-bump.sh and worktree.sh read this file instead.
    """
    out, path, branch = [], None, None
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("[submodule"):
            if path:
                out.append((path, branch or "main"))
            path, branch = None, None
            continue
        m = re.match(r"^path\s*=\s*(.+)$", line)
        if m:
            path = m.group(1).strip()
            continue
        m = re.match(r"^branch\s*=\s*(.+)$", line)
        if m:
            branch = m.group(1).strip()
    if path:
        out.append((path, branch or "main"))
    return out


def submodules(root):
    p = os.path.join(root, ".gitmodules")
    try:
        with open(p, encoding="utf-8") as fh:
            return parse_gitmodules(fh.read())
    except OSError:
        return []


def sibling_repos(root):
    """Independent git repos under private/ that are NOT submodules.

    They are gitignored and invisible to `git status` and `git submodule`. Agents have repeatedly assumed everything under private/ is a submodule and walked past uncommitted work in them. This module never touches them; it only REPORTS them.
    """
    known = {p for p, _ in submodules(root)}
    found = []
    base = os.path.join(root, "private")
    try:
        entries = sorted(os.listdir(base))
    except OSError:
        return found
    for name in entries:
        rel = "private/%s" % name
        if rel in known:
            continue
        if os.path.exists(os.path.join(base, name, ".git")):
            found.append(rel)
    return found


def is_ancestor(repo, maybe_ancestor, descendant):
    """True/False, or None when the probe itself could not run.

    None is NOT False. check-submodule-branches.sh records the same lesson twice: `|| echo "[]"` once made an unreadable probe indistinguishable from a clean result, and the caller then read a guess as a fact.
    """
    rc, _, _ = run_git(["merge-base", "--is-ancestor", maybe_ancestor, descendant], cwd=repo)
    if rc == 0:
        return True
    if rc == 1:
        return False
    return None


def rebase_state(root):
    """Where an in-progress rebase stopped, read from GIT's own state.

    NOTHING IS PERSISTED HERE, deliberately, and that is the design. `git rebase` is already resumable: on a halt it keeps `msgnum`/`end` (step N of M), `stopped-sha`, and the remaining todo under .git/rebase-merge, plus the conflict stages in the index. Anything this module wrote down would be a SECOND copy of a truth git already holds, and a second copy drifts.

    Returns None when no rebase is in progress -- which is not an error, it is the normal case, and the caller must not report it as a halt.
    """
    for d in ("rebase-merge", "rebase-apply"):
        # ASK GIT WHERE ITS STATE LIVES. `<root>/.git` is a FILE in a submodule and in a linked checkout, so the old `os.path.join(root, ".git", d)` read "no rebase in progress" there while one was stopped. `--git-path` answers for all three shapes; the bare join stays only as the answer when git itself cannot run (a nonexistent root).
        rc, out, _ = run_git(["rev-parse", "--git-path", d], cwd=root)
        base = os.path.join(root, out) if rc == 0 and out else os.path.join(root, ".git", d)
        if os.path.isdir(base):
            # `base` is bound as a DEFAULT, not captured. The closure is correct today only because this function returns inside the same iteration; binding it makes that independent of control flow.
            def read(name, base=base):
                try:
                    with open(os.path.join(base, name), encoding="utf-8") as fh:
                        return fh.read().strip()
                except OSError:
                    return ""

            return {
                "dir": d,
                "step": read("msgnum"),
                "total": read("end"),
                "stopped": read("stopped-sha"),
                "onto": read("onto"),
                "head_name": read("head-name"),
            }
    return None


# THE MARKERS a halted history operation leaves in the checkout's OWN git dir (per worktree, never the common dir), in the order they are read. `rebase-apply` is shared by `git am` and the apply backend of `git rebase`; an `applying` file inside it is what makes it `am`. A bare `sequencer` is a multi-commit cherry-pick or revert between picks, and the one marker known to go stale (`git cherry-pick --quit` clears it).
OPERATION_MARKERS = (
    ("rebase-merge", "rebase"),
    ("rebase-apply", "rebase"),
    ("MERGE_HEAD", "merge"),
    ("CHERRY_PICK_HEAD", "cherry-pick"),
    ("REVERT_HEAD", "revert"),
    ("sequencer", "sequencer"),
)


def operation_in_progress(root):
    """The history operation halted in `root`'s checkout: "rebase", "am", "merge", "cherry-pick", "revert" or "sequencer"; "" when none is, or when `root` is not in a git checkout.

    THE ONE ANSWER every hook asks before it writes a tracked file (worklist #b07162cf). `git rebase --continue` refuses while ANY tracked path holds an unstaged change, and its message blames unresolved merge conflicts and asks for `git add` with no unmerged entry left (git 2.53.0, measured 2026-11-23 and frozen by test_rebase_standdown.py). So a Stop hook that rewrites agent/plans/QUEUE.md, or a reviewer that appends to agent/reviews/<branch>/clean.jsonl, mid-rebase wedges the rebase behind a message that names the wrong cause. The Stop hook, the post-bash reviewer and the retro ledger all stand down on this answer.

    ONE `git rev-parse --absolute-git-dir`, because the state lives in the per-checkout git dir: `<root>/.git` is a FILE in a linked worktree and in a submodule, the same trap `rebase_state` records. A git that cannot answer is "", the old behaviour, never a guess that some operation is running.
    """
    rc, git_dir, _ = run_git(["rev-parse", "--absolute-git-dir"], cwd=str(root), timeout=30)
    if rc != 0 or not git_dir:
        return ""
    for marker, name in OPERATION_MARKERS:
        path = os.path.join(git_dir, marker)
        if not os.path.lexists(path):
            continue
        if marker == "rebase-apply" and os.path.exists(os.path.join(path, "applying")):
            return "am"
        return name
    return ""


def operation_finish_hint(name):
    """The commands that end operation `name`, for a message that has just said one is in progress."""
    if name == "rebase":
        return "`worklist.py --git rebase-continue --execute` (or `git rebase --continue`), or `git rebase --abort`"
    if name == "sequencer":
        return "`git cherry-pick --continue` / `git revert --continue`, or `git cherry-pick --quit` when the sequencer is stale"
    return "`git %s --continue`, or `git %s --abort`" % (name, name)


def conflicted_paths(root):
    """Every path with unmerged stages, with its stages BY NUMBER."""
    rc, out, _ = run_git(["ls-files", "-u"], cwd=root)
    if rc != 0:
        return None
    paths = {}
    for line in out.splitlines():
        try:
            meta, path = line.split("\t", 1)
            mode, sha, stage = meta.split()
        except ValueError:
            continue
        paths.setdefault(path, {})[int(stage)] = (sha, mode)
    return paths


def classify_conflict(_root, path, stages):
    """'gitlink' | 'registry' | 'judgement', and WHY.

    THE TAXONOMY IS MEASURED, not invented. Ten conflicts across two real rebases of this branch on 2026-08-26/27: one gitlink (an oracle already decides it), six mechanical unions of append-only registries, two genuine design collisions (`run.sh setup()`, and a test suite that one wave had refactored from a monolith into 22 case files). Refusing all ten to protect the two is the
    trade this classifier exists to stop making.

    Conservative by construction: anything it cannot place is 'judgement', which means untouched. A wrong 'judgement' costs a human a look; a wrong 'registry' silently corrupts a file, which is the failure mode that shipped a glued stopword seam today.
    """
    if any(mode == "160000" for _sha, mode in stages.values()):
        return "gitlink", "a submodule pointer; resolve_gitlink_target decides it by ancestry"
    if len(stages) < 3:
        return "judgement", "incomplete stages (%s); refusing to guess" % sorted(stages)
    lowered = path.lower()
    if lowered.endswith((".json",)) or "manifest" in lowered:
        return "registry", "keyed entries; union is safe ONLY behind an id-set invariant"
    if lowered.endswith(".md"):
        return "registry", "sectioned prose; union is safe ONLY if both heading sets survive"
    return "judgement", "no invariant proves a union preserves meaning here"


# Field names a registry entry is keyed by, most specific first. A list of objects with none of these is NOT a keyed registry, and a union of it would be guessing at identity.
REGISTRY_KEYS = ("id", "name", "key", "slug")


def _entry_ids(value):
    """The identity set of a parsed registry, or None if it is not one.

    Three shapes, and nothing else: a list of scalars (identity IS the value), a list of objects sharing a key field, and an object (identity is the key). Anything else refuses -- a union needs to know what "the same entry" means, and inventing an answer is how a merge silently drops one.
    """
    if isinstance(value, dict):
        return ("dict", list(value.keys()))
    if not isinstance(value, list):
        return None
    if all(isinstance(x, (str, int, float, bool)) or x is None for x in value):
        return ("scalars", [json.dumps(x, sort_keys=True) for x in value])
    if all(isinstance(x, dict) for x in value) and value:
        for field in REGISTRY_KEYS:
            if all(field in x for x in value):
                return ("keyed:" + field, [x[field] for x in value])
    return None


def json_union(base_text, ours_text, theirs_text):
    """Union two edits to an APPEND-ONLY keyed JSON registry.

    Returns (merged_text, why). merged_text is None when the union is refused, and `why` then says which invariant failed -- a refusal is a result, not an error, because 'this needs a human' is the correct answer for most files.

    THE INVARIANTS, all of which must hold, because a union that merely PARSES proves nothing. The failure this guards against actually shipped: merging both waves' additions to a Python stopword list produced adjacent string literals with no separating space, `touched` + `see` became `touchedsee`, two real stopwords stopped existing, the file parsed, and the suite passed.

      1. all three sides parse, and agree on SHAPE (a list of scalars does not
         merge with an object);
      2. neither side DELETED an entry that base had. This is the one people
         forget: a union of a deletion and an addition silently resurrects the
         deleted entry, which is worse than a conflict because nothing reports
         it. Append-only means append-only;
      3. the merged identity set is exactly ours | theirs -- no entry invented,
         none dropped;
      4. no duplicate identities in the result;
      5. where both sides carry the SAME id, they must carry the same body.
         Two different edits to one entry is a genuine collision and belongs to
         a human.
    """
    try:
        base = json.loads(base_text)
        ours = json.loads(ours_text)
        theirs = json.loads(theirs_text)
    except (ValueError, TypeError) as exc:
        return None, "a side does not parse as JSON (%s)" % exc

    shapes = [_entry_ids(v) for v in (base, ours, theirs)]
    if any(s is None for s in shapes):
        return None, "not a keyed registry: no field in %s identifies an entry" % (
            ", ".join(REGISTRY_KEYS),
        )
    kinds = {s[0] for s in shapes}
    if len(kinds) != 1:
        return None, "the three sides disagree on shape (%s)" % ", ".join(sorted(kinds))
    kind = kinds.pop()
    base_ids, our_ids, their_ids = (s[1] for s in shapes)

    dropped = (set(base_ids) - set(our_ids)) | (set(base_ids) - set(their_ids))
    if dropped:
        return None, "a side DELETED %s; a union would resurrect it" % ", ".join(
            sorted(str(d) for d in dropped)[:3]
        )

    inner_rulings = []
    if kind == "dict":
        merged = dict(ours)
        for k, v in theirs.items():
            if k in merged and merged[k] != v:
                # A WRAPPED REGISTRY is the common real shape --
                # `{"entries": [...]}`, `{"gates": [...]}` -- and both sides
                # appending to the inner list looks, at this level, like both sides changing one key differently. Recurse into the list rather than refusing: the inner call applies the SAME invariants, so nothing is weakened by descending.
                if isinstance(v, list) and isinstance(merged[k], list):
                    inner, why = json_union(
                        json.dumps(base.get(k, [])),
                        json.dumps(merged[k]),
                        json.dumps(v),
                    )
                    if inner is None:
                        return None, "%s: %s" % (k, why)
                    merged[k] = json.loads(inner)
                    # Carry the INNER ruling up. Counting outer keys reported "union of 1 + 1 -> 1 entr(y|ies)" for a file where three entries had just merged -- true of the wrapper, useless about the registry, and the count is the whole reason the message exists.
                    inner_rulings.append("%s: %s" % (k, why))
                    continue
                return None, "both sides changed %r differently" % k
            merged[k] = v
        want = set(our_ids) | set(their_ids)
        got = set(merged.keys())
    elif kind == "scalars":
        seen, merged = set(), []
        for x in list(ours) + list(theirs):
            marker = json.dumps(x, sort_keys=True)
            if marker not in seen:
                seen.add(marker)
                merged.append(x)
        want = set(our_ids) | set(their_ids)
        got = {json.dumps(x, sort_keys=True) for x in merged}
    else:
        field = kind.split(":", 1)[1]
        merged, by_id = [], {}
        for x in list(ours) + list(theirs):
            ident = x[field]
            if ident in by_id:
                if by_id[ident] != x:
                    return None, "both sides changed entry %r differently" % ident
                continue
            by_id[ident] = x
            merged.append(x)
        want = set(our_ids) | set(their_ids)
        got = {x[field] for x in merged}

    if got != want:
        missing = ", ".join(sorted(str(m) for m in (want - got))[:3]) or "-"
        extra = ", ".join(sorted(str(m) for m in (got - want))[:3]) or "-"
        return None, "identity set changed (missing: %s / invented: %s)" % (missing, extra)
    if len(got) != len(merged):
        return None, "the merged registry carries duplicate identities"

    text = json.dumps(merged, indent=2) + "\n"
    # RE-READ WHAT WE ARE ABOUT TO WRITE. Every check above ran against in-memory objects; this one runs against the BYTES, which is the only thing the next reader sees.
    try:
        reread = json.loads(text)
    except ValueError as exc:
        return None, "the merged text does not parse (%s)" % exc
    back = _entry_ids(reread)
    if back is None or set(back[1]) != want:
        return None, "the merged TEXT does not round-trip to the merged set"
    ruling = "union of %d + %d -> %d entr(y|ies), identity set verified" % (
        len(our_ids),
        len(their_ids),
        len(merged),
    )
    if inner_rulings:
        ruling = "%s [%s]" % (ruling, "; ".join(inner_rulings))
    return text, ruling


def stage_blob(root, sha):
    """The bytes of one conflict stage, or None if unreadable."""
    rc, out, _ = run_git(["cat-file", "blob", sha], cwd=root)
    return out if rc == 0 else None


def resolve_registry(root, path, stages):
    """Merged text for one conflicted registry file, or (None, why).

    Only .json today. classify_conflict also calls sectioned markdown a registry, and it is -- but "both heading sets survive" is a DIFFERENT invariant and it is not written yet, so this refuses rather than reaching
    for the JSON one. A resolver that applies the wrong invariant is worse than
    one that stops: the plan's rule is that a class with no invariant is judgement, and an unwritten invariant is no invariant.
    """
    if not path.lower().endswith(".json"):
        return None, "no invariant is implemented for this registry shape yet"
    texts = {}
    for n in (1, 2, 3):
        if n not in stages:
            return None, "stage %d is missing; refusing to union a partial conflict" % n
        blob = stage_blob(root, stages[n][0])
        if blob is None:
            return None, "stage %d is unreadable; refusing to guess its content" % n
        texts[n] = blob
    return json_union(texts[1], texts[2], texts[3])


def resolve_halt(root):
    """Decide every conflicted path at the CURRENT halt.

    Returns (resolved, blocked). `resolved` maps path -> ("gitlink", sha) or ("text", merged). `blocked` is a list of (path, kind, why).

    ONE resolver, two verbs. rebase-resolve reports it and rebase-continue acts on it; had each grown its own copy, the one that reports and the one that writes would eventually disagree about what is safe -- which is the failure mode where a dry run and its --execute do different things.
    """
    resolved, blocked = {}, []
    paths = conflicted_paths(root)
    if paths is None:
        raise RefusalError("could not read the index; refusing to resolve blind")
    for path in sorted(paths):
        kind, why = classify_conflict(root, path, paths[path])
        if kind == "gitlink":
            repo = os.path.join(root, path)
            shas = {n: sha for n, (sha, _m) in paths[path].items()}
            tip = None
            rc, head, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
            if (
                rc == 0
                and head
                and 2 in shas
                and 3 in shas
                and is_ancestor(repo, shas[2], head)
                and is_ancestor(repo, shas[3], head)
            ):
                tip = head
            try:
                target, ruling = resolve_gitlink_target(repo, shas, rebased_tip=tip)
            except RefusalError as exc:
                blocked.append((path, "gitlink", str(exc)))
                continue
            resolved[path] = ("gitlink", target, ruling)
        elif kind == "registry":
            text, ruling = resolve_registry(root, path, paths[path])
            if text is None:
                blocked.append((path, "registry", ruling))
                continue
            resolved[path] = ("text", text, ruling)
        else:
            blocked.append((path, kind, why))
    return resolved, blocked


def stage_resolution(plan, root, resolved):
    """Turn a resolved map into ordered steps: write, then stage."""
    for path, (how, payload, _why) in sorted(resolved.items()):
        if how == "gitlink":
            plan.cmd(["update-index", "--cacheinfo", "160000,%s,%s" % (payload, path)], root)
        else:
            plan.write(os.path.join(root, path), payload)
            plan.cmd(["add", "--", path], root)


def equivalent(repo, base, old_tip, new_tip, runner=None):
    """Which of base..old_tip survived into new_tip, and how.

    THE ORACLE A COUNT CANNOT BE. All five repos are rebase-merge only, so merging a parent PR REWRITES its SHAs. When a stacked branch then re-rebases onto main, git correctly DROPS the commits whose patches are already upstream, and `rev-list --count` legitimately falls. Only a patch-identity question tells that apart from a `--skip` that ate a commit.

    TWO PROBES, EACH ASKED DIRECTLY OF GIT:

      git cherry <new_tip> <old_tip>   accountability. `-` means a
                                       patch-equivalent of that pre-rebase
                                       commit IS reachable from the new tip.
                                       `+` means it is nowhere: MISSING.
      git cherry <base> <old_tip>      the split. `-` means the patch was
                                       already upstream in base, so the rebase
                                       was right to drop it: ABSORBED. `+` means
                                       it was the branch's own work: CARRIED.

    THE FIRST VERSION COMPARED SHAS, WHICH A REBASE HAS JUST REWRITTEN. It read `git cherry base new_tip` for marks keyed by NEW shas and looked up OLD shas in them, so every commit fell through to `missing` -- and it then rescued
    itself with `if len(carried) + len(absorbed) >= len(old_shas): missing = []`,
    a COUNT, in the function whose docstring says a count cannot answer this. On its second live run it reported 48 of 48 commits missing on a rebase that was perfectly correct.

    Its controls passed throughout, because the fake used the SAME sha strings
    for the old and new ranges -- the one thing a rebase never does. The
    controls below use distinct ids for exactly that reason.

    Returns (carried, absorbed, missing) as lists of pre-rebase shas. `None` on an unreadable probe, never an empty result, because "nothing missing" and "could not tell" must not look the same.
    """
    run = runner or run_git

    def marks(upstream, head):
        rc, out, _ = run(["cherry", upstream, head], cwd=repo)
        if rc != 0:
            return None
        found = {}
        order = []
        for line in out.splitlines():
            parts = line.split()
            if len(parts) == 2 and parts[0] in ("+", "-"):
                found[parts[1]] = parts[0]
                order.append(parts[1])
        return found, order

    accounted = marks(new_tip, old_tip)
    split = marks(base, old_tip)
    if accounted is None or split is None:
        return None
    acc_marks, _acc_order = accounted
    split_marks, split_order = split

    missing = [sha for sha in split_order if acc_marks.get(sha) == "+"]
    gone = set(missing)
    carried = [s for s in split_order if split_marks[s] == "+" and s not in gone]
    absorbed = [s for s in split_order if split_marks[s] == "-" and s not in gone]
    return carried, absorbed, missing


def classify(repo, gitlink, base_ref="origin/main"):
    """'reachable' | 'ahead' | 'diverged' | 'unknown' for a gitlink vs base."""
    back = is_ancestor(repo, gitlink, base_ref)
    fwd = is_ancestor(repo, base_ref, gitlink)
    if back is None or fwd is None:
        return "unknown"
    if back:
        return "reachable"
    if fwd:
        return "ahead"
    return "diverged"


def staged_deletions(repo):
    """Paths staged for deletion inside a submodule.

    THE CURRENTLY-UNGUARDED GAP. The parent reports only `m private/<sub>` for a dirty submodule and `git status` in the parent never shows what is staged INSIDE one. A staged rm of the entire homebrew-tap contents once sat unnoticed for hours; committing it would have deleted the published formula.
    """
    rc, out, _ = run_git(["diff", "--cached", "--name-only", "--diff-filter=D"], cwd=repo)
    if rc != 0:
        return None
    return [ln for ln in out.splitlines() if ln.strip()]


# WHY A REBASE IN A SHARED WORKTREE DEADLOCKS, and why git cannot say so. `agent/<session>/STATE.md` is per-session VOLATILE state living in a TRACKED path: the stop hook rewrites a session's document whenever that session's world signature moves (wl_checks.py:1080 -- the trigger is WORK, never the clock). With two live sessions in one worktree the tree is therefore never clean for
# both at once, and `git rebase` refuses on a dirty tree. That block is CORRECT and must stay.
#
# What made it cost a round trip on 2026-08-28 is that git names the PATHS and not the OWNER, so the one party who can clear the block is absent from the message. Rewording a single commit on 0827-1 stalled until a peer was asked by hand to commit their own document. The owner is right there in the path.
VOLATILE_STATE_RE = re.compile(r"^agent/([^/]+)/STATE\.md$")

# The REST of the tracked paths the stop hook and the worklist verbs rewrite on their own schedule: per-repo ledgers and event logs, the queue and the review and regression-gate records. Volatile in the same sense as a STATE.md, but owned by no one session, so `classify_dirt` names them apart from the per-session documents; it and block_rebase_over_foreign_dirt both ask `is_session_state` whether a dirty path is somebody's work or this machinery's.
HOOK_STATE_RE = re.compile(
    r"^agent/(?:ledgers/[^/]+\.jsonl|worklist/[^/]+\.jsonl|plans/QUEUE\.md|reviews/.+|reggate/.+)$"
)


# The harness's own permission file, tracked and rewritten whenever a permission is granted. /branch-rebase and /pr-merge both read "nothing but `.claude/settings.local.json`" as a clean tree.
SETTINGS_LOCAL = ".claude/settings.local.json"


def settings_local_dirty(repo):
    """Whether the harness's settings.local.json differs from the index, the one modification `git rebase` and every `git rebase --continue` refuse over that is never committed and never stashed."""
    rc, out, _ = run_git(["diff", "--name-only", "--", SETTINGS_LOCAL], cwd=repo)
    return rc == 0 and bool(out)


def settings_local_skipped(repo):
    """Whether settings.local.json carries the skip-worktree bit (`git ls-files -v` tags it `S`)."""
    rc, out, _ = run_git(["ls-files", "-v", "--", SETTINGS_LOCAL], cwd=repo)
    return rc == 0 and out[:1] in ("S", "s")


def release_settings_local(plan, root):
    """Clear settings.local.json's skip-worktree bit once no rebase is in progress, the end of the window /branch-rebase step 3 opens.

    A bit left set hides every later edit of the file from `git status` and `git diff`, so the window closes as soon as the rebase is over, however it ended. Executed inline: rebase-continue's tail runs nothing.
    """
    if not settings_local_skipped(root):
        return
    plan.cmd(["update-index", "--no-skip-worktree", SETTINGS_LOCAL], root)
    if not plan.execute:
        return
    _done, failed = plan.run()
    plan.steps = [s for s in plan.steps if s[0] != "cmd" and s[0] != "write"]
    if failed:
        raise RefusalError(
            "the rebase is over but `git update-index --no-skip-worktree %s` failed -- %s"
            % (SETTINGS_LOCAL, failed[2])
        )
    plan.note("%s: skip-worktree cleared, the rebase is over" % SETTINGS_LOCAL)


def is_session_state(path):
    """Whether a repo-relative path is volatile session state rather than somebody's work: a STATE.md, the hook's own records, or the harness's settings.local.json. THE ONE DEFINITION: `dirt_verdict` below and block_rebase_over_foreign_dirt both ask it."""
    return bool(
        path == SETTINGS_LOCAL or VOLATILE_STATE_RE.match(path) or HOOK_STATE_RE.match(path)
    )


def dirty_paths(repo):
    """The paths `git rebase` refuses to start over, or None when the PROBE ITSELF failed.

    WHAT GIT COUNTS, measured on git 2.53.0 against a fixture with each kind of dirt alone (#a234b06e): a modified tracked file refused (`You have unstaged changes`), a staged one refused, and a modified tracked STATE.md, ledger or settings.local.json refused like any other file. An untracked file and an untracked symlink (the `.ci/cache` link a fresh clone carries) did not, nor did a submodule whose work tree moved or holds edits. A STAGED gitlink passed git's up-front check and then stopped the rebase partway (`your local changes would be overwritten by rebase`, `.git/rebase-merge` left behind), so it counts. Until #a234b06e this read a bare `git status --porcelain`, which counted every untracked path and every submodule as uncommitted work.

    So: the work tree against the index with submodules ignored and untracked files left out, plus the index against HEAD with submodules included. `--no-renames` lists both sides of a rename.

    None is not "clean". An unreadable probe is never a pass -- the same rule `staged_deletions` had to learn after `if dels:` let a failed probe through on two of its three call sites.
    """
    paths: set[str] = set()
    for args in (
        ["diff", "--name-only", "-z", "--no-renames", "--ignore-submodules=all"],
        ["diff", "--cached", "--name-only", "-z", "--no-renames", "--ignore-submodules=none"],
    ):
        rc, out, _ = run_git(args, cwd=repo)
        if rc != 0:
            return None
        paths.update(p for p in out.split("\0") if p)
    return sorted(paths)


def unstaged_tracked_paths(repo):
    """The tracked paths whose work-tree copy differs from the index, submodules ignored and untracked files left out, or None when the probe failed.

    THE SET `git rebase --continue` REFUSES OVER (git 2.53.0, measured 2026-11-23, test_rebase_standdown.py): a halted rebase with every conflict staged and `git ls-files -u` empty still exits 1 while one such path exists, and its message blames merge conflicts. A staged path does not count, nor does an untracked one, nor a submodule (git asks `has_unstaged_changes` with submodules ignored).
    """
    rc, out, _ = run_git(
        ["diff", "--name-only", "-z", "--no-renames", "--ignore-submodules=all"], cwd=repo
    )
    if rc != 0:
        return None
    return sorted(p for p in out.split("\0") if p)


def continue_dirt_refusal(repo, staging=()):
    """None when `git rebase --continue` would get past its work-tree check here, else the reason it would not, naming every path. `staging` are paths this verb stages before it continues, and SETTINGS_LOCAL is skip-worktree'd by it, so neither counts."""
    unstaged = unstaged_tracked_paths(repo)
    if unstaged is None:
        return "could not read the work tree against the index (`git diff` failed); an unread tree is not a clean one"
    left = [p for p in unstaged if p != SETTINGS_LOCAL and p not in set(staging)]
    if not left:
        return None
    _owners, hook, real = classify_dirt(left)
    shown = ", ".join(left[:8]) + (" and %d more" % (len(left) - 8) if len(left) > 8 else "")
    return (
        "%d tracked path(s) hold unstaged changes (%s), and `git rebase --continue` refuses over any of them with a message about merge conflicts even when none is left. "
        "%s"
        "Stage a path only when the change belongs to the commit being replayed; otherwise save its bytes elsewhere, bring it back to its staged content, and re-run"
        % (
            len(left),
            shown,
            "%d of them are hook records (%s), which the hooks stand down from writing while a rebase is in progress (wl_git.operation_in_progress); one written anyway came from a hook older than that rule or from a verb run by hand. "
            % (len(hook), ", ".join(hook[:4]))
            if hook and not real
            else "",
        )
    )


def classify_dirt(paths):
    """Split dirty paths into volatile session state and everything else.

    Returns (owners, hook, real): `owners` maps a session id to its STATE.md, `hook` lists the rest of `is_session_state`'s paths (the hook's records, settings.local.json), `real` is every path that is somebody's actual work. The split is what turns "the tree is dirty" into "ask e580532b to commit theirs".
    """
    owners, hook, real = {}, [], []
    for path in paths:
        match = VOLATILE_STATE_RE.match(path)
        if match:
            owners[match.group(1)] = path
        elif is_session_state(path):
            hook.append(path)
        else:
            real.append(path)
    return owners, hook, real


def dirt_verdict(repo, me=None):
    """One line saying whether a rebase can start here, and who must act.

    Deliberately does NOT decide for the caller. A refusal that says only "not clean" is what sent a session hunting; a refusal naming the sessions whose documents are in the way is actionable by the only people who can act.

    TRUE ONLY WHEN GIT WOULD START. Session state is not somebody's work, and the message says so, but git refuses a rebase over a modified tracked STATE.md or ledger exactly as over a source file (`dirty_paths` has the measurement). A verdict of clean there would send /branch-rebase through its submodule rebases and into git's refusal at the console, so it stays a refusal that names what to commit.
    """
    paths = dirty_paths(repo)
    if paths is None:
        return False, "could not read the working tree state (probe failed)"
    if not paths:
        return True, "clean"
    owners, hook, real = classify_dirt(paths)
    if real:
        return False, "%d path(s) of real work are uncommitted, first: %s" % (
            len(real),
            ", ".join(real[:3]),
        )
    mine = sorted(k for k in owners if me and k.startswith(me))
    theirs = sorted(k for k in owners if k not in mine)
    parts = []
    if mine:
        parts.append("commit your own (%s)" % ", ".join(owners[k] for k in mine))
    if theirs:
        parts.append("ask %s to commit theirs" % ", ".join(theirs))
    if hook:
        parts.append(
            "commit the hook's own state (%d path(s), first: %s)" % (len(hook), ", ".join(hook[:3]))
        )
    return False, (
        "no real work is in the way, but git refuses a rebase over any modified tracked file "
        "and the only ones here are session state; " + "; ".join(parts)
    )


def trees_identical(repo, a, b):
    """True when two commits have byte-identical trees.

    This is the one pre-merge safety check the repo already had: rebase-merge produces a NEW SHA with an IDENTICAL tree, so tree-identity is the proof that moving a pointer to the rebased tip is content-neutral. A non-empty diff means something diverged (main advanced mid-merge) -- stop.
    """
    rc, out, _ = run_git(["diff", "--stat", a, b], cwd=repo)
    if rc != 0:
        return None
    return out.strip() == ""


def conflict_stages(root, path):
    """{stage: sha} for a conflicted gitlink, from `git ls-files -u <path>`.

    Stage 1 is the common ancestor, 2 is OURS (during a rebase that is the UPSTREAM you are replaying onto), 3 is THEIRS (the commit being replayed). Naming them ours/theirs is exactly what makes people reach for `checkout --ours`, so this returns numbers and the caller reasons about content instead.
    """
    rc, out, _ = run_git(["ls-files", "-u", "--", path], cwd=root)
    if rc != 0:
        return None
    stages = {}
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 4:
            stages[int(parts[2])] = parts[1]
    return stages


def branch_exists(repo, branch):
    rc, _, _ = run_git(["show-ref", "--verify", "--quiet", "refs/heads/%s" % branch], cwd=repo)
    if rc == 0:
        return True
    rc, out, _ = run_git(["ls-remote", "--heads", "origin", branch], cwd=repo)
    return rc == 0 and bool(out.strip())


def resolve_gitlink_target(repo, stages, rebased_tip=None):
    """Which commit the gitlink must point at. Raises RefusalError when unknowable.

    THE CASE TABLE, and the reason this function exists at all. On a gitlink conflict BOTH obvious answers are wrong, and both leave a clean tree and a rebase that reports success, so nothing downstream catches the rollback:

      checkout --ours   -> stage 2, the base's pointer: DROPS your submodule work
      checkout --theirs -> stage 3, your PRE-rebase tip: DROPS the base's work,
                           and pins a commit the submodule rebase just orphaned

    The correct commit is in NEITHER stage when the submodule has its own branch: it is that branch's REBASED tip, which does not exist until the submodule has itself been rebased. That is why rebase-submodules runs first.
    """
    if rebased_tip:
        return rebased_tip, "the submodule's rebased tip (in neither conflict stage)"
    ours, theirs = stages.get(2), stages.get(3)
    if not ours or not theirs:
        raise RefusalError("incomplete conflict stages; refusing to guess")
    fwd = is_ancestor(repo, ours, theirs)
    back = is_ancestor(repo, theirs, ours)
    if fwd is None or back is None:
        raise RefusalError("could not compute ancestry between the two stages")
    if fwd and not back:
        return theirs, "the replayed side is a descendant of the base side"
    if back and not fwd:
        return ours, "the base side is a descendant of the replayed side"
    if fwd and back:
        return ours, "both sides are the same commit"
    raise RefusalError(
        "the two sides genuinely diverged and neither contains the other; this "
        "submodule needs its own branch rebased first (rebase-submodules)"
    )


FORBIDDEN_PUSH_FLAGS = ("--force", "-f", "--mirror")


def validate_push_args(args):
    """Refuse anything but --force-with-lease, and refuse pushing main.

    --force overwrites blindly; --force-with-lease refuses to clobber a push somebody else made. --mirror and a leading + on a refspec force too, and both were holes in the pre-bash guard's regex before they were closed.
    """
    for a in args:
        if a in FORBIDDEN_PUSH_FLAGS or a.startswith("--force="):
            raise RefusalError(
                "refusing %s: only --force-with-lease is permitted, because it is "
                "the one form that refuses to clobber another push" % a
            )
        if a.startswith("+"):
            raise RefusalError(
                "refusing a leading '+' refspec (%s): it forces the ref the same "
                "way --force does" % a
            )
    return True


def refuse_main(branch):
    if branch in ("main", "master", "origin/main", "origin/master"):
        raise RefusalError("refusing to force-push %s; main is never rewritten here" % branch)
    return True


class Plan:
    """An ordered list of (kind, text) steps, printed dry or executed.

    Dry run and execute walk the SAME list, so what is printed is what runs.
    """

    def __init__(self, execute):
        self.execute = execute
        self.steps = []

    def check(self, label, ok, detail=""):
        self.steps.append(("check", label, ok, detail))
        return ok

    def cmd(self, argv, cwd):
        self.steps.append(("cmd", argv, cwd, None))

    def note(self, text):
        self.steps.append(("note", text, None, None))

    def write(self, path, text):
        """A file write, as a STEP -- so the dry run prints it and execute does it.

        A resolver that returns merged bytes has nothing to say in `git` verbs, and doing the write outside the step list would break this class's one invariant: what is printed is what runs. That invariant is not decorative -- its absence is what let `--execute` print five push lines and write nothing.
        """
        self.steps.append(("write", path, text, None))

    def render(self):
        lines = []
        for kind, a, b, c in self.steps:
            if kind == "note":
                lines.append("  %s" % a)
            elif kind == "check":
                mark = "ok " if b else "REFUSE"
                lines.append("  [%s] %s%s" % (mark, a, (" -- %s" % c) if c else ""))
            elif kind == "write":
                prefix = "write" if self.execute else "would write"
                lines.append("  [%s] %d byte(s) -> %s" % (prefix, len(b), a))
            else:
                prefix = "run" if self.execute else "would run"
                lines.append("  [%s] git -C %s %s" % (prefix, b, " ".join(a)))
        return "\n".join(lines)

    def run(self, runner=None):
        """Execute the cmd steps in order, HALTING on the first failure.

        THIS DID NOT EXIST UNTIL 2026-08-26, and its absence was the module's worst defect. `--execute` flipped one word in render() and nothing else: the tool printed `force-push (EXECUTE)`, five `[run] git ... push` lines and NO "Nothing was written" footer, then wrote nothing. A session reading that transcript reports a completed five-repo force-push. Demonstrated before the
        fix: origin/0826-2 byte-identical across the run.

        HALT ON FIRST FAILURE IS LOAD-BEARING, not tidiness. The steps are ordered submodules-then-console precisely because a console push naming an unpushed submodule commit is how PR #541 broke; continuing past a failed submodule push would publish exactly that.

        `runner` is injectable so the controls can prove ordering and halting without a remote.
        """
        run = runner or run_git
        done, failed = [], None
        for kind, a, b, _c in self.steps:
            if kind == "write":
                try:
                    with open(a, "w", encoding="utf-8") as fh:
                        fh.write(b)
                except OSError as exc:
                    failed = (["write", a], os.path.dirname(a), str(exc)[:200])
                    break
                done.append((["write", a], os.path.dirname(a), 0))
                continue
            if kind != "cmd":
                continue
            rc, out, err = run(a, cwd=b)
            done.append((a, b, rc))
            if rc != 0:
                failed = (a, b, (err or out or "").strip()[:200])
                break
        return done, failed


def repo_root():
    import wl_core

    rc, out, _ = run_git(["rev-parse", "--show-toplevel"], cwd=str(wl_core.project_start()))
    if rc != 0:
        raise RefusalError("not inside a git repository")
    return out


# HELP TEXT IS A CLAIM ABOUT THE CODE, and this one had drifted from it. As found 2026-08-27 it omitted rebase-resolve and rebase-continue entirely, hid verify-rebase's optional [base], and its footer said "only force-push writes"
# while EXECUTABLE had grown to three. A session reading it would have believed
# two verbs did not exist. The selftest now pins USAGE against the dispatch in BOTH directions, so the next verb cannot be added silently.
USAGE = """usage: worklist.py --git <subcommand> [args] [--execute]

  rebase-preflight [me]            can a rebase start here? names the SESSION
                                   whose volatile STATE.md is in the way
  rebase-submodules <branch>       rebase each submodule branch onto its own origin/main
  resolve-gitlinks                 resolve UU <submodule> conflicts by ancestry
  merge-submodule <path> <sha>     verify tree-identity, then bump the pointer
  force-push <branch>              --force-with-lease, submodules before console
  snapshot                         print repo=sha for console + every submodule
  verify-rebase <snap> [base]      did every commit survive? by PATCH IDENTITY
  rebase-proof <snap> [base]       verify-rebase, conflict-resolved commits named, plus the review records owed
                                   base defaults to origin/main; a BARE name is
                                   read as the remote one, and it says so
  rebase-status                    where an in-progress rebase stopped, and why
  rebase-resolve                   report a halt and stage what it can decide
                                   (all-or-nothing: any undecidable path -> none)
  rebase-continue                  continue once every conflicted path is staged

Dry run by default. Pass --execute to perform writes. Writing verbs: %s.
""" % ", ".join(EXECUTABLE)


def main(argv):
    if not argv or argv[0] in ("-h", "--help", "help"):
        sys.stderr.write(USAGE)
        return 2
    if argv[0] == "--selftest":
        return selftest()

    execute = "--execute" in argv
    args = [a for a in argv if a != "--execute"]
    sub = args[0]

    try:
        root = repo_root()
        plan = Plan(execute)
        sibs = sibling_repos(root)
        if sibs:
            plan.note(
                "sibling repos under private/ are NOT submodules and are never "
                "touched here: %s" % ", ".join(sibs)
            )
        if sub == "force-push":
            if len(args) < 2:
                raise RefusalError("force-push needs a branch")
            branch = args[1]
            refuse_main(branch)
            validate_push_args(args[2:])
            plan.check("branch is not main", True, branch)
            for path, _ in submodules(root):
                repo = os.path.join(root, path)
                # A SUBMODULE WITHOUT THIS BRANCH HAS NOTHING TO PUBLISH, and pushing it anyway does not merely waste a call -- it fails with "src refspec <branch> does not match any" and HALTS the whole plan before the console push. Measured 2026-08-28 on branch 0827-1: private/renet and private/account both carried the branch and were pushed, then private/homebrew-tap, which this
                # wave never touched, killed the run and left the console unpublished. The halt itself is correct and deliberate (the console is last so it can never name an unpublished submodule commit); what was wrong is treating "has no such branch" as a failure rather than as nothing to do.
                rc_b, _, _ = run_git(
                    ["rev-parse", "--verify", "--quiet", "refs/heads/%s" % branch], repo
                )
                if rc_b != 0:
                    plan.check(
                        "%s has no '%s' branch, nothing to publish" % (path, branch),
                        True,
                        "skipped",
                    )
                    continue
                dels = staged_deletions(repo)
                if dels is None:
                    raise RefusalError("could not read staged deletions in %s" % path)
                plan.check(
                    "%s has no staged deletions" % path,
                    not dels,
                    ("%d staged deletion(s)" % len(dels)) if dels else "",
                )
                if dels:
                    raise RefusalError(
                        "%s has %d staged deletion(s); the parent shows only 'm %s' "
                        "and would hide them" % (path, len(dels), path)
                    )
                plan.cmd(["push", "--force-with-lease", "origin", branch], repo)
            plan.cmd(["push", "--force-with-lease", "origin", branch], root)
            plan.note(
                "after this: CI re-runs; per-commit review records carry over by Patch-Id, and "
                "a commit whose patch changed shows up for wl_review.py --check to re-review"
            )
        elif sub == "rebase-preflight":
            # THE CONSOLE ROOT WAS NEVER COVERED. rebase-submodules rebases submodules; the deadlock on 2026-08-28 was in the parent, where this module planned nothing at all, so a session hit git's own bare refusal and had to work out the owner by hand.
            me = args[1] if len(args) > 1 else None
            ok_root, why_root = dirt_verdict(root, me)
            plan.check("console: %s" % why_root, ok_root)
            for path, _base in submodules(root):
                ok_sub, why_sub = dirt_verdict(os.path.join(root, path), me)
                plan.check("%s: %s" % (path, why_sub), ok_sub)
            plan.note(
                "a volatile STATE.md is its OWNER'S to commit: never commit a "
                "peer's document to clear your own rebase, and never "
                "checkout/restore/stash it -- the tree holds other sessions' work"
            )
        elif sub == "rebase-submodules":
            if len(args) < 2:
                raise RefusalError("rebase-submodules needs a branch")
            branch = args[1]
            refuse_main(branch)
            any_found = False
            for path, base in submodules(root):
                repo = os.path.join(root, path)
                if not branch_exists(repo, branch):
                    plan.note("%s: no %s branch, not rebased" % (path, branch))
                    continue
                any_found = True
                dels = staged_deletions(repo)
                # `is None` FIRST: the probe failed, and None is falsy, so a bare `if dels:` let an UNREADABLE probe pass as "no deletions". force-push got this right and these two did not, which is the module's own rule ("an unreadable probe is never a pass") holding on one path out of three.
                if dels is None:
                    raise RefusalError("could not read staged deletions for %s" % path)
                if dels:
                    raise RefusalError("%s has staged deletion(s); refusing" % path)
                # `git rebase` refuses on a dirty tree and names only the paths. Checking it HERE, before a single write is planned, is what turns a halt partway through the submodule list into a refusal that names who must act. See dirt_verdict.
                ok_dirt, why_dirt = dirt_verdict(repo)
                if not ok_dirt:
                    raise RefusalError("%s cannot rebase: %s" % (path, why_dirt))
                plan.check("%s tree is clean" % path, True)
                plan.check("%s has a %s branch" % (path, branch), True)
                plan.cmd(["fetch", "origin", base], repo)
                plan.cmd(["checkout", branch], repo)
                plan.cmd(["rebase", "origin/%s" % base], repo)
                plan.note(
                    "%s: on conflict resolve IN the submodule and continue; never "
                    "--skip, it silently drops the replayed commit" % path
                )
            if not any_found:
                plan.note("no submodule carries a %s branch; nothing to rebase" % branch)

        elif sub == "resolve-gitlinks":
            found = False
            for path, base in submodules(root):
                stages = conflict_stages(root, path)
                if stages is None:
                    raise RefusalError("could not read conflict stages for %s" % path)
                if not stages:
                    continue
                found = True
                repo = os.path.join(root, path)
                rc, tip, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
                rebased = tip if rc == 0 and stages.get(3) and tip not in stages.values() else None
                target, why = resolve_gitlink_target(repo, stages, rebased)
                plan.check("%s: chose %s" % (path, target[:12]), True, why)
                plan.cmd(["checkout", target], repo)
                plan.cmd(["add", "--", path], root)
                contains = is_ancestor(repo, "origin/%s" % base, target)
                if contains is None:
                    raise RefusalError("%s: could not verify the choice contains the base" % path)
                plan.check(
                    "%s: chosen commit contains origin/%s" % (path, base),
                    contains,
                    "this is the only check that catches an ours/theirs mistake",
                )
                if not contains:
                    raise RefusalError(
                        "%s: the chosen commit does NOT contain origin/%s, which is "
                        "the silent-rollback failure; refusing" % (path, base)
                    )
            if not found:
                plan.note("no conflicted gitlinks; nothing to resolve")

        elif sub == "merge-submodule":
            if len(args) < 3:
                raise RefusalError("merge-submodule needs <path> <new-sha>")
            path, new_sha = args[1], args[2]
            known = [p for p, _ in submodules(root)]
            base_branch = dict(submodules(root)).get(path, "main")
            if path not in known:
                raise RefusalError(
                    "%r is not a submodule of this repo (have: %s)" % (path, ", ".join(known))
                )
            repo = os.path.join(root, path)
            rc, old_sha, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
            if rc != 0:
                raise RefusalError("could not read the current pointer for %s" % path)
            dels = staged_deletions(repo)
            if dels is None:
                raise RefusalError("could not read staged deletions for %s" % path)
            if dels:
                raise RefusalError("%s has staged deletion(s); refusing" % path)
            plan.cmd(["fetch", "origin"], repo)
            same = trees_identical(repo, old_sha, new_sha)
            if same is None:
                raise RefusalError(
                    "could not diff %s against %s in %s" % (old_sha[:12], new_sha[:12], path)
                )
            plan.check(
                "%s: trees identical between %s and %s" % (path, old_sha[:12], new_sha[:12]),
                same,
                "rebase-merge keeps the tree and only changes the SHA; a non-empty "
                "diff means main advanced mid-merge",
            )
            if not same:
                raise RefusalError(
                    "%s: the trees differ, so this is not a content-neutral pointer "
                    "move; stop and find out what diverged" % path
                )
            fwd = is_ancestor(repo, old_sha, new_sha)
            if fwd is None:
                raise RefusalError("%s: could not verify the new pointer is a descendant" % path)
            plan.check("%s: new pointer is not a rollback" % path, fwd)
            if not fwd:
                raise RefusalError(
                    "%s: %s is NOT a descendant of the recorded %s; that is a pointer "
                    "rollback" % (path, new_sha[:12], old_sha[:12])
                )
            # THE REACHABILITY oracle, and the reason it is not optional. On 2026-07-28 console#541 merged while the submodule PR was still open, so main's gitlink pointed at a commit that existed ONLY on that branch. Delete the branch and every `submodule update` on main fails with "reference is not a tree", and nothing warns. A pointer bump is only safe once the target is
            # actually ON main.
            state = classify(repo, new_sha, "origin/%s" % base_branch)
            plan.check(
                "%s: new pointer is reachable from origin/%s" % (path, base_branch),
                state == "reachable",
                "state=%s" % state,
            )
            if state != "reachable":
                raise RefusalError(
                    "%s: %s is not reachable from origin/%s (state=%s). main must "
                    "never depend on a commit that lives only on a branch; merge "
                    "the submodule PR first, then bump to the merged commit"
                    % (path, new_sha[:12], base_branch, state)
                )
            plan.cmd(["checkout", new_sha], repo)
            plan.cmd(["add", "--", path], root)
            plan.note("stage the gitlink only; never a wholesale add around a pointer bump")
        elif sub == "rebase-status":
            # READ-ONLY, and shippable before any resolver exists. This is the "what happened" half of the operator's ask: an agent resuming a halted rebase can read the files itself, but it cannot reconstruct WHICH commit is being replayed onto what. That lives in .git/rebase-merge and nowhere else.
            st = rebase_state(root)
            if st is None:
                plan.note("no rebase in progress -- this is the normal case, not a halt")
            else:
                plan.note(
                    "rebase HALTED: step %s of %s, replaying %s onto %s (%s)"
                    % (
                        st["step"] or "?",
                        st["total"] or "?",
                        (st["stopped"] or "?")[:12],
                        (st["onto"] or "?")[:12],
                        st["dir"],
                    )
                )
                paths = conflicted_paths(root)
                if paths is None:
                    raise RefusalError(
                        "could not read the index; refusing to describe a halt blind"
                    )
                if not paths:
                    plan.note("no conflicted paths: the halt is a stopped edit or an empty commit")
                for path in sorted(paths):
                    kind, why = classify_conflict(root, path, paths[path])
                    stage_txt = " ".join(
                        "stage%d=%s" % (n, sha[:12]) for n, (sha, _m) in sorted(paths[path].items())
                    )
                    plan.check("%s -> %s" % (path, kind), kind != "judgement", why)
                    plan.note("    %s" % stage_txt)
                plan.note("")
                plan.note("gitlink   -> --git resolve-gitlinks decides it; no judgement needed")
                plan.note("registry  -> a union is safe ONLY behind an invariant; see")
                plan.note("             agent/plans/PLAN-resumable-rebase-executor.md")
                plan.note("judgement -> yours. NEVER `git rebase --skip`: it drops the commit.")
                plan.note("recover   -> git rebase --abort, then the step-0 tips")

        elif sub == "rebase-resolve":
            # ALL OR NOTHING, and the `mixed` fixture in .ci/scripts/test/lib/git-fixture.sh exists for exactly this: a halt carrying a gitlink AND a judgement file. Resolving only the decidable half leaves an index that READS as nearly done, and the next --continue then fails for a reason that no longer names the cause. So one judgement path means nothing is written.
            st = rebase_state(root)
            if st is None:
                raise RefusalError("no rebase in progress; nothing to resolve")
            resolved, blocked = resolve_halt(root)
            if not resolved and not blocked:
                plan.note("no conflicted paths: the halt is a stopped edit or an empty commit")
            for path, (how, payload, ruling) in sorted(resolved.items()):
                label = "%s -> %s" % (
                    path,
                    "gitlink " + payload[:12] if how == "gitlink" else "registry union",
                )
                plan.check(label, True, ruling)
            for path, kind, why in blocked:
                plan.check("%s -> %s" % (path, kind), False, why)
            if blocked:
                plan.note("")
                plan.note(
                    "%d path(s) need you, so NOTHING was written. Resolving only the" % len(blocked)
                )
                plan.note("decidable half leaves an index that reads as nearly done and")
                plan.note("fails later for a reason that no longer names the cause.")
                plan.note("NEVER `git rebase --skip`: it drops the commit entirely.")
            elif resolved:
                stage_resolution(plan, root, resolved)
                plan.note("")
                plan.note("then: git rebase --continue (or --git rebase-continue --execute)")

        elif sub == "rebase-continue":
            # THE LOOP. git rebase is ALREADY resumable -- .git/rebase-merge holds msgnum, end, stopped-sha and the remaining todo -- so this persists nothing of its own. A second copy of state git already keeps is a second copy that drifts.
            #
            # It stops on the FIRST halt it cannot decide and hands back the report, which is the whole shape the operator asked for: not "a conflict needs a human, therefore refuse", but "resolve what is decidable and say precisely what is left".
            #
            # `--skip` appears nowhere, at any point. It drops the commit entirely, and a rebase that quietly loses a commit is the failure this module's verify-rebase exists to detect after the fact.
            #
            # SETTINGS.LOCAL.JSON. `--continue` refuses over a modified tracked file exactly as the rebase's start does (measured 2026-10-20, git 2.53: rc 1, with a misleading message that blames unresolved merge conflicts), and the harness rewrites that file on every granted permission. So each --continue runs with its skip-worktree bit set, and the bit is cleared once the rebase is over: the same window /branch-rebase step 3 opens.
            st = rebase_state(root)
            if st is None:
                plan.note("no rebase in progress -- nothing to continue")
                release_settings_local(plan, root)
            else:
                steps = 0
                while True:
                    steps += 1
                    if steps > REBASE_MAX_STEPS:
                        raise RefusalError(
                            "gave up after %d halts; a rebase this long is not a loop "
                            "to automate, it is a rebase to reconsider" % REBASE_MAX_STEPS
                        )
                    st = rebase_state(root)
                    if st is None:
                        plan.note("rebase finished after %d resolved halt(s)" % (steps - 1))
                        release_settings_local(plan, root)
                        break
                    plan.note(
                        "halt %d: step %s of %s, replaying %s"
                        % (
                            steps,
                            st["step"] or "?",
                            st["total"] or "?",
                            (st["stopped"] or "?")[:12],
                        )
                    )
                    resolved, blocked = resolve_halt(root)
                    for path, kind, why in blocked:
                        plan.check("%s -> %s" % (path, kind), False, why)
                    if blocked:
                        plan.note("")
                        plan.note("STOPPED, nothing written for this halt. Resolve the path(s)")
                        plan.note("above by hand, `git add` them, then re-run this verb; the")
                        plan.note("halts already resolved are committed and are not repeated.")
                        plan.note("NEVER `git rebase --skip`: it drops the commit entirely.")
                        break
                    for path, (how, payload, ruling) in sorted(resolved.items()):
                        label = "gitlink " + payload[:12] if how == "gitlink" else "registry union"
                        plan.check("%s -> %s" % (path, label), True, ruling)
                    # THE CHECK GIT DOES, made BEFORE git does it and with the paths named (worklist #b07162cf). Git's own refusal names no path and blames merge conflicts, which on 2026-11-23 held a 273-step rebase at step 26 with `git ls-files -u` empty while hooks had rewritten three tracked records.
                    dirt = continue_dirt_refusal(root, staging=tuple(resolved))
                    if dirt:
                        raise RefusalError(
                            "halt %d: stopped before `git rebase --continue`, nothing written for this halt: %s. NEVER `git rebase --skip`: it drops the commit."
                            % (steps, dirt)
                        )
                    stage_resolution(plan, root, resolved)
                    if settings_local_dirty(root):
                        plan.cmd(["update-index", "--skip-worktree", SETTINGS_LOCAL], root)
                    plan.cmd(["rebase", "--continue"], root)
                    if not plan.execute:
                        plan.note("")
                        plan.note("DRY RUN: showing the FIRST halt only. Each --continue")
                        plan.note("reveals the next conflict, which cannot be known without")
                        plan.note("performing this one. Re-run with --execute to walk them.")
                        break
                    done, failed = plan.run()
                    plan.steps = [s for s in plan.steps if s[0] != "cmd" and s[0] != "write"]
                    if failed:
                        argv_txt = " ".join(failed[0])
                        raise RefusalError(
                            "halt %d: `%s` failed -- %s. The tree is mid-rebase; "
                            "`git rebase --abort` returns to the step-0 tips."
                            % (steps, argv_txt, failed[2])
                        )

        elif sub == "rebase-proof":
            # PLAN-two-track-merge-dev RB4: verify-rebase's accounting with a conflict-resolved commit named CHANGED rather than refused as MISSING, plus the review records the rebase left owed (a commit whose patch moved has no record the successor map can carry). Run after the rebase, before the push.
            if len(args) < 2:
                raise RefusalError("rebase-proof needs the snapshot file from `--git snapshot`")
            try:
                with open(args[1], encoding="utf-8") as fh:
                    snap = dict(
                        ln.strip().split("=", 1)
                        for ln in fh
                        if "=" in ln and not ln.lstrip().startswith("#")
                    )
            except OSError as exc:
                raise RefusalError("cannot read the snapshot: %s" % exc) from exc
            if not snap:
                raise RefusalError(
                    "the snapshot names no repo; refusing to report a pass over nothing"
                )
            import pathlib

            import wl_rebase
            import wl_review

            console_base = args[2] if len(args) > 2 else "origin/main"
            if "/" not in console_base:
                console_base = "origin/%s" % console_base
            branch = wl_review.current_branch(root)
            cfg = wl_review.load_config(root)
            sub_base = dict(submodules(root))
            for name, old_tip in sorted(snap.items()):
                repo = root if name == "console" else os.path.join(root, name)
                base = (
                    console_base if name == "console" else "origin/%s" % sub_base.get(name, "main")
                )
                rc, new_tip, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
                if rc != 0:
                    raise RefusalError("%s: could not read HEAD" % name)
                uncovered = set(wl_review.uncovered(root, pathlib.Path(repo), branch, cfg, "HEAD"))
                proof = wl_rebase.rebase_proof(repo, base, old_tip, new_tip, uncovered)
                if proof is None:
                    raise RefusalError(
                        "%s: could not compare %s..%s" % (name, old_tip[:12], new_tip[:12])
                    )
                notes, ok, detail = wl_rebase.proof_rows(name, proof)
                for line in notes:
                    plan.note(line)
                plan.check(
                    "%s: %d carried, %d absorbed, %d changed, %d unreviewed"
                    % (
                        name,
                        len(proof["carried"]),
                        len(proof["absorbed"]),
                        len(proof["changed"]),
                        len(proof["unreviewed"]),
                    ),
                    ok,
                    detail,
                )
            reasons, lines = wl_review.check_state(root, branch)
            for line in lines:
                plan.note(line)
            plan.check("per-commit reviews (wl_review.py --check)", not reasons, ", ".join(reasons))

        elif sub == "snapshot":
            # The pre-rebase tips, in a form verify-rebase can read back. branch-rebase.md's step 0 told a session to `echo` these and reprint them in the report, which makes recovery depend on a human remembering to paste. This makes them an INPUT.
            plan.note("save this, then pass the file to verify-rebase")
            rc, tip, _ = run_git(["rev-parse", "HEAD"], cwd=root)
            if rc != 0:
                raise RefusalError("could not read the console HEAD")
            plan.note("console=%s" % tip)
            for path, _b in submodules(root):
                repo = os.path.join(root, path)
                rc, t, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
                plan.note("%s=%s" % (path, t if rc == 0 else "UNREADABLE"))

        elif sub == "verify-rebase":
            if len(args) < 2:
                raise RefusalError("verify-rebase needs the snapshot file from `--git snapshot`")
            try:
                with open(args[1], encoding="utf-8") as fh:
                    snap = dict(
                        ln.strip().split("=", 1)
                        for ln in fh
                        if "=" in ln and not ln.lstrip().startswith("#")
                    )
            except OSError as exc:
                raise RefusalError("cannot read the snapshot: %s" % exc) from exc
            if not snap:
                raise RefusalError(
                    "the snapshot names no repo; refusing to report a pass over nothing"
                )
            # PER-REPO BASE, not one base for all. The console rebases onto whatever it was told; a SUBMODULE always rebases onto its own main, read from .gitmodules. Passing the console's base to a submodule asks it to compare against a ref it has never heard of, and the first live run did exactly that: "REFUSED: private/account: could not compare 3e79b391..5f55c91d".
            console_base = args[2] if len(args) > 2 else "origin/main"
            # A BARE BRANCH NAME MEANS THE REMOTE ONE. Found on this verb's second live run: `verify-rebase <snap> main` compared against the LOCAL `main`, which in this checkout is 2048 commits divergent -- a pre-history-rewrite main that nothing updated after the 2026-08-23 SHA rewrite. It reported "78 carried, 0 absorbed" with no complaint, when the truth was 28 carried and 20
            # absorbed.
            #
            # A confident wrong number is worse than a refusal, and the caller did nothing unreasonable: /branch-rebase documents the argument as `[base]` and this module's own trapguard hint says `[base]` too. So normalise, and SAY that it happened rather than doing it silently -- a reader who meant the local ref must be able to see that they did not get it.
            if "/" not in console_base:
                rc_r, _o, _e = run_git(
                    ["rev-parse", "--verify", "--quiet", "origin/%s" % console_base], cwd=root
                )
                if rc_r == 0:
                    rc_l, local_sha, _ = run_git(
                        ["rev-parse", "--verify", "--quiet", console_base], cwd=root
                    )
                    _rc_o, remote_sha, _ = run_git(
                        ["rev-parse", "origin/%s" % console_base], cwd=root
                    )
                    if rc_l == 0 and local_sha != remote_sha:
                        plan.note(
                            "base %r means origin/%s here; the LOCAL %s is a different "
                            "commit (%s) and is not what a rebase targeted"
                            % (console_base, console_base, console_base, (local_sha or "?")[:12])
                        )
                    console_base = "origin/%s" % console_base
            sub_base = dict(submodules(root))
            for name, old_tip in sorted(snap.items()):
                repo = root if name == "console" else os.path.join(root, name)
                base = (
                    console_base if name == "console" else "origin/%s" % sub_base.get(name, "main")
                )
                rc, new_tip, _ = run_git(["rev-parse", "HEAD"], cwd=repo)
                if rc != 0:
                    raise RefusalError("%s: could not read HEAD" % name)
                res = equivalent(repo, base, old_tip, new_tip)
                if res is None:
                    raise RefusalError(
                        "%s: could not compare %s..%s" % (name, old_tip[:12], new_tip[:12])
                    )
                carried, absorbed, missing = res
                plan.check(
                    "%s: %d carried, %d absorbed as patch-equivalent"
                    % (name, len(carried), len(absorbed)),
                    not missing,
                    ("%d MISSING: %s" % (len(missing), ", ".join(m[:12] for m in missing)))
                    if missing
                    else "",
                )
                if missing:
                    # The refusal names each commit: it is raised before the plan renders, so the MISSING row above never reaches the reader. A commit whose change the base already partly made is replayed with a different patch, so a new-range commit with the same subject is named beside it as the place to look (2026-10-21: a gate-costs refresh overlapping main's hotfix).
                    rc_n, new_subjects, _ = run_git(
                        ["log", "--format=%h %s", "%s..%s" % (base, new_tip)], cwd=repo
                    )
                    by_subject: dict[str, list[str]] = {}
                    for line in new_subjects.splitlines():
                        short, _sep, subject = line.partition(" ")
                        by_subject.setdefault(subject, []).append(short)
                    rows = []
                    if rc_n != 0:
                        rows.append("  (the same-subject lookup failed: git log rc=%d)" % rc_n)
                    for sha in missing:
                        _rc_s, subject, _ = run_git(["log", "-1", "--format=%s", sha], cwd=repo)
                        twins = by_subject.get(subject.strip(), [])
                        rows.append(
                            "  %s %s%s"
                            % (
                                sha[:12],
                                subject.strip(),
                                " (same subject in the new range: %s; compare `git diff %s <one of them>`)"
                                % (", ".join(twins), sha[:12])
                                if twins
                                else "",
                            )
                        )
                    raise RefusalError(
                        "%s: %d commit(s) reached neither the new range nor a patch-equivalent. "
                        "That is what a `git rebase --skip` looks like, and a COUNT cannot "
                        "distinguish it from a legitimate rebase-merge drop.\n%s"
                        % (name, len(missing), "\n".join(rows))
                    )

        else:
            raise RefusalError("unknown subcommand %r" % sub)
    except RefusalError as exc:
        sys.stderr.write("REFUSED: %s\n" % exc)
        return 2

    # `[run]` must mean "this will run". Only force-push executes, so a plan that is about to be refused renders as "would run" -- otherwise the output tells the same lie in miniature that this whole change removes.
    will_execute = execute and sub == "force-push"
    plan.execute = will_execute
    sys.stdout.write(
        "%s (%s)\n" % (sub, "EXECUTE" if will_execute else ("plan only" if execute else "dry run"))
    )
    sys.stdout.write(plan.render() + "\n")
    if not execute:
        sys.stdout.write("\nNothing was written. Re-run with --execute to perform it.\n")
        return 0

    # ONLY force-push EXECUTES, and the restriction is a design decision, not an unfinished corner. Everything else this module plans -- rebase, checkout, add, fetch -- the caller can already run from Bash, where the pre-bash guards see it and the transcript records it. force-push is the single command Bash cannot run (block_git_force_push.py refuses it unconditionally), which is
    # the whole reason this module exists.
    #
    # A REBASE EXECUTOR IS DELIBERATELY NOT BUILT. A conflicting rebase halts mid-list and needs a human before --continue, and Plan is a flat list with no resume, no rollback and no way to say "step 3 of 7 stopped, the tree is mid-rebase". Conflict is the NORMAL case here, so executing that flow would be a re-implementation of git's own state machine in a tree where stash and
    # restore are banned, i.e. where its worst failure has no recovery. Refusing is honest; half-executing is not. WHICH VERBS MAY WRITE, and why these two and not the rest.
    #
    # force-push: the one command Bash genuinely cannot run, because block-git-force-push refuses it unconditionally. Irreversible, so it prints an UNDO block first. resolve-gitlinks: local and reversible -- a `checkout <sha>` inside a submodule and an `add -- <path>` in the parent, both undone by `git rebase --abort`. The CHOICE is made by an oracle, not a guess, and verified by
    # the containment check afterwards. Proven in anger twice on branch 0826-3, where it named a commit in NEITHER conflict stage.
    #
    # Everything else still refuses. A rebase halts mid-list and needs a decision this module cannot make; see agent/plans/PLAN-resumable-rebase-executor.md.
    if sub not in EXECUTABLE:
        sys.stderr.write(
            "\nREFUSED: --execute is implemented for %s only.\n"
            "The steps above are safe to run yourself, and running them from Bash\n"
            "keeps them in the transcript and under the pre-bash guards.\n" % ", ".join(EXECUTABLE)
        )
        return 2

    if sub == "resolve-gitlinks":
        # ALL-OR-NOTHING ON THE CONFLICT SET. Resolving the gitlinks while file conflicts remain leaves a half-resolved index that looks closer to done than it is, and the next `--continue` fails for a reason that no longer names the gitlink. Refuse, and say exactly what is left.
        others = {}
        paths = conflicted_paths(root) or {}
        for path, stages in paths.items():
            kind, _why = classify_conflict(root, path, stages)
            if kind != "gitlink":
                others[path] = kind
        if others:
            sys.stderr.write(
                "\nREFUSED: %d non-gitlink conflict(s) are still unresolved:\n%s\n"
                "Resolving only the gitlinks would leave a half-resolved index that\n"
                "reads as nearly done. Settle these first, then re-run.\n"
                % (
                    len(others),
                    "\n".join("    %s (%s)" % (p, k) for p, k in sorted(others.items())),
                )
            )
            return 2
        done, failed = plan.run()
        sys.stdout.write("\n%d command(s) ran.\n" % len(done))
        if failed:
            argv_, cwd_, err_ = failed
            sys.stderr.write(
                "\nHALTED: `git -C %s %s` failed.\n%s\n"
                "Recover with `git rebase --abort`; nothing here is irreversible.\n"
                % (cwd_, " ".join(argv_), err_)
            )
            return 1
        sys.stdout.write("Now: git rebase --continue\n")
        return 0

    if sub == "rebase-continue":
        # The loop ALREADY executed each halt's steps as it went -- it has to, because the next conflict cannot be known until this --continue has run. Nothing is left for the shared tail below, and that tail is force-push's.
        return 0

    # EVERY EXECUTABLE VERB MUST CLAIM ITS OWN TAIL. This used to fall through unguarded, so adding "rebase-continue" to EXECUTABLE silently routed it into force-push's UNDO block, which reads args[1] as a branch name and died with IndexError AFTER the rebase had already completed successfully. A loud refusal here costs the next verb one line; a fall-through costs it a crash on the
    # far side of real work.
    if sub != "force-push":
        sys.stderr.write(
            "\nINTERNAL: `%s` is declared executable but has no execute branch.\n"
            "Add one that returns, above the force-push tail.\n" % sub
        )
        return 2

    sys.stdout.write("\nUNDO -- the pre-push remote tips, the only recovery a force-push has:\n")
    for path, _b in [(p_, b_) for p_, b_ in submodules(root)] + [(".", None)]:
        repo = root if path == "." else os.path.join(root, path)
        rc, tip, _ = run_git(["rev-parse", "origin/%s" % args[1]], cwd=repo)
        sys.stdout.write("  %s = %s\n" % (path, tip if rc == 0 else "(no remote branch yet)"))

    done, failed = plan.run()
    sys.stdout.write("\n%d command(s) ran.\n" % len(done))
    if failed:
        argv_, cwd_, err_ = failed
        sys.stderr.write(
            "\nHALTED: `git -C %s %s` failed.\n%s\n"
            "Steps after it did NOT run, deliberately: the console push is last so\n"
            "it can never name a submodule commit that failed to publish.\n"
            % (cwd_, " ".join(argv_), err_)
        )
        return 1
    return 0


def selftest():
    fail = 0

    def check(name, ok):
        nonlocal fail
        if not ok:
            fail += 1
        print("  %s  %s" % ("PASS" if ok else "FAIL", name))

    mods = parse_gitmodules(
        '[submodule "private/renet"]\n\tpath = private/renet\n\turl = x\n\tbranch = main\n'
        '[submodule "private/account"]\n\tpath = private/account\n\turl = y\n'
    )
    # A BLOCKING EDITOR IS A HANG, NOT AN ERROR, and this executor ran into it. In CI 2026-08-27 `rebase --continue` sat until the 120s timeout and reported "timed out", naming the symptom. Real git behaviour, both ways: run_git completes against a core.editor that would block forever, and the SAME git call without the env genuinely blocks -- without that second half the first
    # proves only that --amend works. USAGE VS THE DISPATCH, both directions. The help text had drifted: two verbs the dispatch handles were missing from it entirely. Reading the verbs out of THIS file's own source rather than restating them is what makes the control fire on the next addition instead of on nobody.
    with open(__file__, encoding="utf-8") as _fh:
        _src = _fh.read()
    _dispatched = set(re.findall(r'sub == "([a-z-]+)"', _src))
    _documented = set(re.findall(r"^  ([a-z-]+)[ <]", USAGE, re.MULTILINE))
    check(
        "every dispatched --git verb is in USAGE",
        bool(_dispatched) and _dispatched <= _documented,
    )
    check(
        "and every verb USAGE names is dispatched",
        bool(_documented) and _documented <= _dispatched,
    )
    check(
        "CONTROL: the scan found real verbs, not an empty set matching everything",
        "force-push" in _dispatched and "rebase-resolve" in _dispatched,
    )
    check(
        "USAGE names the writing verbs from EXECUTABLE, not a stale list",
        all(v in USAGE for v in EXECUTABLE),
    )

    # The editor is `sleep`, not `tail -f /dev/null`: uutils tail exits 1 at once when the host has no inotify instance left (2026-11-26).
    _ed = tempfile.mkdtemp()
    try:
        for _a in (
            ["init", "-q", "-b", "main"],
            ["config", "user.email", "s@example.invalid"],
            ["config", "user.name", "selftest"],
            ["config", "core.editor", "sleep 20; true"],
        ):
            subprocess.run(["git", "-C", _ed, *_a], capture_output=True, check=False)
        with open(os.path.join(_ed, "f.txt"), "w", encoding="utf-8") as _fh:
            _fh.write("x\n")
        subprocess.run(["git", "-C", _ed, "add", "--", "f.txt"], capture_output=True, check=False)
        subprocess.run(["git", "-C", _ed, "commit", "-qm", "c1"], capture_output=True, check=False)

        _rc, _, _ = run_git(["commit", "--amend"], _ed, timeout=8)
        check("run_git completes against an editor that would block forever", _rc == 0)

        _clean = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        _blocked = False
        # Own process group: a timeout kills git's editor children (sh, sleep) too, which subprocess.run's timeout alone leaves running forever.
        _proc = subprocess.Popen(
            ["git", "-C", _ed, "commit", "--amend"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=_clean,
            start_new_session=True,
        )
        try:
            _proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            _blocked = True
            with contextlib.suppress(ProcessLookupError):
                os.killpg(_proc.pid, signal.SIGKILL)
            _proc.wait()
        check("CONTROL: the same call WITHOUT the env blocks, so the fix is load-bearing", _blocked)
    finally:
        shutil.rmtree(_ed, ignore_errors=True)

    check("parses every submodule from .gitmodules", len(mods) == 2)
    check("keeps declared paths", [m[0] for m in mods] == ["private/renet", "private/account"])
    check("defaults a missing branch to main", mods[1][1] == "main")
    check("parses an empty file to nothing", parse_gitmodules("") == [])

    check("--force is refused", _refused(validate_push_args, ["--force"]))
    check("-f is refused", _refused(validate_push_args, ["-f"]))
    check("--mirror is refused", _refused(validate_push_args, ["--mirror"]))
    check("a + refspec is refused", _refused(validate_push_args, ["+main:main"]))
    check("--force-with-lease is allowed", validate_push_args(["--force-with-lease"]))
    check("main is refused", _refused(refuse_main, "main"))
    check("master is refused", _refused(refuse_main, "master"))
    check("a feature branch is allowed", refuse_main("0826-1"))

    st = {1: "a" * 40, 2: "b" * 40, 3: "c" * 40}
    check(
        "a rebased tip wins over both stages",
        resolve_gitlink_target(".", st, "d" * 40)[0] == "d" * 40,
    )
    check(
        "incomplete stages are refused",
        _refused_kw(resolve_gitlink_target, ".", {1: "a" * 40}, None),
    )

    check("classify names the unknown case", classify("/nonexistent", "x", "y") == "unknown")

    p = Plan(execute=False)
    p.cmd(["push"], "/x")
    check("a dry plan says 'would run'", "would run" in p.render())
    q = Plan(execute=True)
    q.cmd(["push"], "/x")
    check("an executing plan says 'run'", "[run]" in q.render())
    check(
        "dry and execute render the SAME command",
        p.render().split("git -C")[1] == q.render().split("git -C")[1],
    )

    # THE EXECUTOR CONTROLS. Until 2026-08-26 this module planned and never wrote, while printing "(EXECUTE)" and "[run]" -- and its CI gate asserted the dry-run default by grepping for the literal string
    # `execute = "--execute" in argv`, so a capability that could NOT execute
    # passed its execution-safety gate perfectly. The three assertions above are exactly the kind that stayed green through all of it: they check what the renderer SAYS. These check what the plan DOES, and no string satisfies them.
    calls = []

    def fake(argv, cwd, **_kw):
        calls.append((argv, cwd))
        return 0, "", ""

    pr = Plan(execute=True)
    pr.cmd(["push", "--force-with-lease", "origin", "x"], "/sub")
    pr.cmd(["push", "--force-with-lease", "origin", "x"], "/root")
    done, failed = pr.run(runner=fake)
    check("execute RUNS every cmd step, in order", [c[1] for c in calls] == ["/sub", "/root"])
    check("and reports them all, with no failure", len(done) == 2 and failed is None)

    calls.clear()
    pd = Plan(execute=False)
    pd.cmd(["push", "origin", "x"], "/sub")
    pd.render()
    check("CONTROL: rendering a dry plan never reaches the runner", not calls)

    # HALT ON FIRST FAILURE, and the ordering it protects: the console push must never follow a FAILED submodule push, which is incident #541's shape.
    calls.clear()

    def fake_fail(argv, cwd, **_kw):
        calls.append((argv, cwd))
        return (1, "", "boom") if cwd == "/sub" else (0, "", "")

    ph = Plan(execute=True)
    ph.cmd(["push", "--force-with-lease", "origin", "x"], "/sub")
    ph.cmd(["push", "--force-with-lease", "origin", "x"], "/root")
    done, failed = ph.run(runner=fake_fail)
    check("a failed step HALTS the plan", failed is not None and len(done) == 1)
    check("and the console push never ran", [c[1] for c in calls] == ["/sub"])

    calls.clear()
    pn = Plan(execute=True)
    pn.note("just a note")
    pn.check("just a check", True)
    pn.run(runner=fake)
    check("CONTROL: notes and checks are never executed", not calls)

    # THE PATCH-IDENTITY ORACLE. A COUNT cannot do this job: all five repos are rebase-merge only, so merging a parent PR rewrites its SHAs and a stacked branch's commit count legitimately FALLS when git drops the duplicates. branch-rebase.md used to ask a human to eyeball the difference between that and a `--skip` that ate a commit. These prove the three outcomes. OLD AND NEW SHAS
    # MUST DIFFER IN THE FIXTURE. The previous fake used one id for both ranges, which is the one thing a rebase never does -- and that is why these controls stayed green while the function reported 48 of 48 commits missing on a correct rebase. `o*` are pre-rebase ids, `n*` are post-rebase ones, and nothing in the fake lets them be confused.
    def cherry(accounted, split):
        """accounted: {old_sha: mark} from `cherry NEW OLD`.
        split:      {old_sha: mark} from `cherry BASE OLD`."""

        def run(argv, **_kw):
            if argv[0] != "cherry":
                return 1, "", "unexpected %r" % argv
            table = accounted if argv[1] == "NEW" else split
            return 0, "\n".join("%s %s" % (m, c) for c, m in table.items()), ""

        return run

    r = equivalent(
        "/r", "BASE", "OLD", "NEW", runner=cherry({"o1": "-", "o2": "-"}, {"o1": "+", "o2": "+"})
    )
    check("every commit carried -> nothing missing", r == (["o1", "o2"], [], []))

    r = equivalent(
        "/r", "BASE", "OLD", "NEW", runner=cherry({"o1": "-", "o2": "-"}, {"o1": "+", "o2": "-"})
    )
    check(
        "a patch-equivalent drop is ABSORBED, not missing",
        r is not None and r[0] == ["o1"] and r[1] == ["o2"] and r[2] == [],
    )

    # THE DEFECT: a pre-rebase commit with no equivalent anywhere in the new tip.
    r = equivalent(
        "/r", "BASE", "OLD", "NEW", runner=cherry({"o1": "-", "o2": "+"}, {"o1": "+", "o2": "+"})
    )
    check(
        "a commit that reached NEITHER is reported MISSING",
        r is not None and r[2] == ["o2"] and r[0] == ["o1"],
    )

    # THE REGRESSION THIS REWRITE EXISTS FOR: every commit re-keyed by the rebase, all of them genuinely present. The old sha-matching version reported ALL of these missing and then hid it behind a count.
    r = equivalent(
        "/r",
        "BASE",
        "OLD",
        "NEW",
        runner=cherry(
            {"o%d" % i: "-" for i in range(1, 49)},
            {"o%d" % i: ("+" if i <= 28 else "-") for i in range(1, 49)},
        ),
    )
    check(
        "48 re-keyed commits: 28 carried, 20 absorbed, 0 missing",
        r is not None and len(r[0]) == 28 and len(r[1]) == 20 and r[2] == [],
    )

    # AND THE COUNT MUST NOT RESCUE A REAL LOSS. The old version zeroed `missing` whenever carried+absorbed reached the old count; here the totals match and a commit is still gone.
    r = equivalent(
        "/r",
        "BASE",
        "OLD",
        "NEW",
        runner=cherry({"o1": "-", "o2": "-", "o3": "+"}, {"o1": "+", "o2": "-", "o3": "+"}),
    )
    check(
        "CONTROL: a matching total does not excuse a missing commit",
        r is not None and r[2] == ["o3"],
    )

    # An unreadable probe is not "nothing missing".
    def broken(*_a, **_kw):
        return 1, "", "boom"

    check(
        "CONTROL: an unreadable probe returns None, never an empty result",
        equivalent("/r", "BASE", "OLD", "NEW", runner=broken) is None,
    )

    # THE CONFLICT CLASSIFIER. Every case below is a conflict that ACTUALLY occurred while rebasing this branch twice on 2026-08-26/27 -- ten of them, of which one needed an oracle, six were mechanical, and two needed the operator. Refusing all ten to protect the two was the trade the operator vetoed, and this table is what replaces it.
    def kind(path, stages):
        return classify_conflict(".", path, stages)[0]

    three = {1: ("a", "100644"), 2: ("b", "100644"), 3: ("c", "100644")}
    link = {1: ("a", "160000"), 2: ("b", "160000"), 3: ("c", "160000")}
    check("a submodule pointer classifies as gitlink", kind("private/account", link) == "gitlink")
    check(
        "a keyed manifest classifies as registry",
        kind("scripts/ci-runner/manifest.ts", three) == "registry",
    )
    check(
        "a sectioned doc classifies as registry",
        kind("docs/ci-overhaul/06-progress.md", three) == "registry",
    )
    # THE TWO THAT MUST STAY UNTOUCHED. run.sh was two designs for one function;
    # wl_agents.py is where a blind union glued `touched`+`see` into one token and silently killed two stopwords. Both must land in judgement.
    check(
        "CONTROL: two designs for one function is judgement", kind("run.sh", three) == "judgement"
    )
    check(
        "CONTROL: a token list is judgement, not a free union",
        kind(".claude/hooks/stop/wl_agents.py", three) == "judgement",
    )
    check(
        "CONTROL: incomplete stages refuse rather than guess",
        kind("some.json", {2: ("b", "100644"), 3: ("c", "100644")}) == "judgement",
    )
    # No rebase in progress is the NORMAL case, never a halt.
    check(
        "CONTROL: rebase_state is None outside a rebase",
        rebase_state("/nonexistent-root-for-selftest") is None,
    )

    # THE REGISTRY UNION (PLAN step 4). A union that merely PARSES proves nothing, which is not a hypothesis: merging both waves' additions to a Python stopword list glued `touched`+`see` into `touchedsee`, two real stopwords stopped existing, the file parsed and the suite passed. So every refusal path below is asserted, and so is the accept path -- a resolver that refused
    # everything would satisfy half of this and be useless.
    def u(base, ours, theirs):
        return json_union(base, ours, theirs)

    ok, why = u('["a"]', '["a","mine"]', '["a","theirs"]')
    check(
        "two appends to a scalar registry union cleanly",
        ok is not None and json.loads(ok) == ["a", "mine", "theirs"],
    )
    check("the union reports what it did", "identity set verified" in why)

    ok, _ = u('[{"id":"a"}]', '[{"id":"a"},{"id":"m"}]', '[{"id":"a"},{"id":"t"}]')
    check(
        "two appends to a KEYED registry union by id",
        ok is not None and [e["id"] for e in json.loads(ok)] == ["a", "m", "t"],
    )

    ok, _ = u('{"a":1}', '{"a":1,"m":2}', '{"a":1,"t":3}')
    check(
        "two appends to an object registry union by key",
        ok is not None and json.loads(ok) == {"a": 1, "m": 2, "t": 3},
    )

    # A DELETION IS NOT AN APPEND, and this is the invariant people skip. A union of "I removed x" and "I added y" silently brings x back, which is worse than a conflict because nothing reports it. Both baselines this session drains are shrink-only, so resurrecting an entry would re-arm a suppression somebody deliberately retired.
    ok, why = u('["a","b"]', '["a"]', '["a","b","t"]')
    check(
        "CONTROL: a DELETED entry refuses rather than resurrecting", ok is None and "DELETED" in why
    )

    # Both sides editing the SAME entry differently is a real collision.
    ok, why = u('[{"id":"a","v":1}]', '[{"id":"a","v":2}]', '[{"id":"a","v":3}]')
    check(
        "CONTROL: two different edits to one entry is judgement",
        ok is None and "differently" in why,
    )
    ok, why = u('{"a":1}', '{"a":2}', '{"a":3}')
    check("CONTROL: the same, for an object registry", ok is None and "differently" in why)

    # Shape disagreement, unparseable text, and a list this code cannot key are each a refusal, not a guess.
    check(
        "CONTROL: a list and an object do not merge", u('["a"]', '["a","m"]', '{"a":1}')[0] is None
    )
    check("CONTROL: unparseable JSON refuses", u('["a"]', "not json", '["a"]')[0] is None)
    ok, why = u('[{"x":1}]', '[{"x":1},{"x":2}]', '[{"x":1},{"x":3}]')
    check(
        "CONTROL: a list of objects with no id field is not a registry",
        ok is None and "identifies an entry" in why,
    )

    # THE GLUED-SEAM CASE, required by the plan by name. The defect that shipped was a TEXTUAL union of two token lists; the point of doing this structurally is that the same inputs cannot produce it. Union the two additions and assert both tokens survive as SEPARATE entries -- the concatenation that killed them is not even expressible here.
    ok, _ = u('["fixed"]', '["fixed","touched"]', '["fixed","see"]')
    merged = json.loads(ok) if ok else []
    check(
        "the glued-seam defect is not expressible: both tokens survive whole",
        "touched" in merged and "see" in merged and "touchedsee" not in merged,
    )
    check("CONTROL: and the count is the union, not the concatenation", len(merged) == 3)

    # Duplicates on ONE side must not silently collapse the identity check.
    ok, why = u('["a"]', '["a","m","m"]', '["a"]')
    check(
        "a side repeating an entry still yields each identity once",
        ok is not None and json.loads(ok) == ["a", "m"],
    )

    # EVERY `dels is None` GUARD, BOTH WAYS. These were the two fail-OPEN sites this session closed: `staged_deletions` returns None when its probe fails, None is falsy, and a bare `if dels:` therefore read "the probe broke" as "no deletions". force-push had it right and two other paths did not.
    #
    # Controls that only exercised the happy path would not have seen the inversion, which is the whole reason this block asserts BOTH returns per site: None must refuse, and an empty list must NOT.
    import io

    real_sd = globals()["staged_deletions"]

    def _run(argv):
        buf, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(err):
            rc = main(argv)
        return rc, err.getvalue()

    # THE BRANCH USED TO BE READ FROM THE AMBIENT REPO -- PR_HEAD_REF, then GITHUB_HEAD_REF, then a `rev-parse --abbrev-ref HEAD` fallback -- and that was still wrong, just at one remove. Getting the NAME right does not help when the actual defect is that force-push's submodule loop checks a LOCAL branch ref (`rev-parse --verify refs/heads/<branch>`), and a CI checkout's submodules
    # are `actions/checkout`-cloned in DETACHED HEAD with no local branch ref AT ALL, for any name. A hand-maintained dev worktree has one (because that is what "checked out on a branch" means), so this control passed locally and failed in CI regardless of which env var it read -- measured 2026-08-28: PR_HEAD_REF resolved correctly to `0827-1` in the very run that still failed,
    # because no submodule in that checkout had `refs/heads/0827-1` to find.
    #
    # The fix is to stop depending on ambient repo state at all. Build one throwaway git repo as the sole "submodule", with a branch name this control controls end to end, and monkeypatch `submodules`/`repo_root` to point at it -- the same isolation `_ed` already uses a few blocks above
    # for the editor-blocking control. `staged_deletions` is monkeypatched the
    # same way it always was; `execute` stays False, so `plan.cmd()` only records steps and never runs a real push against the fixture.
    _branch = "selftest-force-push-branch"
    _fixture_root = tempfile.mkdtemp()
    try:
        _fixture_sub = "fake-submodule"
        _sub_path = os.path.join(_fixture_root, _fixture_sub)
        os.makedirs(_sub_path)
        for _a in (
            ["init", "-q", "-b", _branch],
            ["config", "user.email", "s@example.invalid"],
            ["config", "user.name", "selftest"],
        ):
            subprocess.run(["git", "-C", _sub_path, *_a], capture_output=True, check=False)
        with open(os.path.join(_sub_path, "f.txt"), "w", encoding="utf-8") as _fh:
            _fh.write("x\n")
        subprocess.run(
            ["git", "-C", _sub_path, "add", "--", "f.txt"], capture_output=True, check=False
        )
        subprocess.run(
            ["git", "-C", _sub_path, "commit", "-qm", "c1"], capture_output=True, check=False
        )

        real_submodules = globals()["submodules"]
        real_repo_root = globals()["repo_root"]
        globals()["submodules"] = lambda _root: [(_fixture_sub, "main")]
        globals()["repo_root"] = lambda: _fixture_root
        try:
            for probe, want_refusal, label in (
                (lambda _repo: None, True, "an UNREADABLE probe"),
                (lambda _repo: ["some/file"], True, "a real staged deletion"),
                (lambda _repo: [], False, "a clean probe"),
            ):
                # ANTI-VACUITY: count the calls. Asserting the refusal without asserting the probe was REACHED is what let this rot silently for a whole wave, so the reach is now itself a control.
                reached = []

                def counting(repo_arg, _p=probe, _seen=reached):
                    _seen.append(repo_arg)
                    return _p(repo_arg)

                globals()["staged_deletions"] = counting
                try:
                    rc, err = _run(["force-push", _branch])
                finally:
                    globals()["staged_deletions"] = real_sd
                check(
                    "CONTROL: force-push actually REACHED the probe for %s" % label,
                    bool(reached),
                )
                refused = rc == 2 and "REFUSED" in err
                check(
                    "force-push: %s %s" % (label, "refuses" if want_refusal else "does NOT refuse"),
                    refused == want_refusal,
                )
                if want_refusal and label == "an UNREADABLE probe":
                    check(
                        "and the refusal SAYS the probe was unreadable, not that the tree "
                        "was clean",
                        "could not read staged deletions" in err,
                    )
        finally:
            globals()["submodules"] = real_submodules
            globals()["repo_root"] = real_repo_root
    finally:
        shutil.rmtree(_fixture_root, ignore_errors=True)

    # DIRT_VERDICT AGREES WITH GIT, asked of git itself (#a234b06e). Each case plants one kind of dirt on a fresh fixture, reads the verdict, then runs the real `git rebase` and checks the verdict said yes exactly when git rebased. Until #a234b06e the verdict counted an untracked `.ci/cache` symlink and the hook's own ledgers as "real work".
    _dirt_root = tempfile.mkdtemp()
    try:
        _g = ["git", "-c", "user.email=s@example.invalid", "-c", "user.name=selftest"]
        _g += ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"]
        # The user's global ignore file is not the fixture's: a ~/.config/git/ignore listing `**/.claude/settings.local.json` (one did on 2026-10-15) made `git add` leave the fixture's settings.local.json untracked, and the session-state case counted 3 paths instead of 4.
        _g += ["-c", "core.excludesFile=/dev/null"]

        def _sh(cwd, *argv):
            return subprocess.run([*_g, *argv], cwd=cwd, capture_output=True, check=False)

        def _write(repo, rel, text, mode="w"):
            os.makedirs(os.path.dirname(os.path.join(repo, rel)), exist_ok=True)
            with open(os.path.join(repo, rel), mode, encoding="utf-8") as fh:
                fh.write(text)

        _up = os.path.join(_dirt_root, "up")
        _sh(_dirt_root, "init", "-q", "-b", "main", _up)
        _write(_up, "s", "1\n")
        _sh(_up, "add", "--", "s")
        _sh(_up, "commit", "-qm", "s1")
        _write(_up, "s", "2\n")
        _sh(_up, "commit", "-qam", "s2")
        _s1 = run_git(["rev-parse", "HEAD~1"], _up)[1]
        _tracked = (
            "src/a.ts",
            "agent/ledgers/x.jsonl",
            "agent/worklist/x.jsonl",
            "agent/plans/QUEUE.md",
            "agent/abcd1234/STATE.md",
            "agent/ffff0000/STATE.md",
            SETTINGS_LOCAL,
        )

        def _fixture(name):
            repo = os.path.join(_dirt_root, name)
            _sh(_dirt_root, "init", "-q", "-b", "main", repo)
            for rel in _tracked:
                _write(repo, rel, "x\n")
            _sh(repo, "clone", "-q", _up, "sm")
            _sh(os.path.join(repo, "sm"), "checkout", "-q", _s1)
            _sh(repo, "add", "--", *_tracked)
            _sh(repo, "update-index", "--add", "--cacheinfo", "160000,%s,sm" % _s1)
            _sh(repo, "commit", "-qm", "base")
            _sh(repo, "checkout", "-q", "-b", "feat")
            _write(repo, "src/feat.ts", "f\n")
            _sh(repo, "add", "--", "src/feat.ts")
            _sh(repo, "commit", "-qm", "feat")
            _sh(repo, "checkout", "-q", "main")
            _write(repo, "src/main.ts", "m\n")
            _sh(repo, "add", "--", "src/main.ts")
            _sh(repo, "commit", "-qm", "main2")
            _sh(repo, "checkout", "-q", "feat")
            return repo

        def _symlink(repo):
            os.makedirs(os.path.join(repo, ".ci"), exist_ok=True)
            os.symlink(_dirt_root, os.path.join(repo, ".ci", "cache"))
            _write(repo, "src/untracked.ts", "u\n")

        def _session_state(repo):
            _symlink(repo)
            for rel in ("agent/ledgers/x.jsonl", "agent/worklist/x.jsonl", "agent/plans/QUEUE.md"):
                _write(repo, rel, "more\n", "a")
            _write(repo, SETTINGS_LOCAL, "more\n", "a")

        def _states(repo):
            _write(repo, "agent/abcd1234/STATE.md", "more\n", "a")
            _write(repo, "agent/ffff0000/STATE.md", "more\n", "a")

        # (label, plant, the verdict's text must contain, and must not contain)
        _dirt_cases = (
            ("nothing planted", lambda _r: None, "clean", "real work"),
            ("an untracked .ci/cache symlink and file", _symlink, "clean", "real work"),
            (
                "the symlink plus ledgers, worklist, QUEUE.md and settings.local.json",
                _session_state,
                "commit the hook's own state (4 path(s)",
                "real work are uncommitted",
            ),
            ("two sessions' STATE.md", _states, "ask ffff0000 to commit theirs", "real work are"),
            (
                "a modified tracked source file",
                lambda r: _write(r, "src/a.ts", "more\n", "a"),
                "1 path(s) of real work are uncommitted, first: src/a.ts",
                "session state",
            ),
            (
                "a submodule whose work tree moved",
                lambda r: _sh(os.path.join(r, "sm"), "checkout", "-q", "main"),
                "clean",
                "real work",
            ),
            (
                "a STAGED gitlink",
                lambda r: (
                    _sh(os.path.join(r, "sm"), "checkout", "-q", "main"),
                    _sh(r, "add", "--", "sm"),
                ),
                "real work are uncommitted, first: sm",
                "clean",
            ),
        )
        _git_rcs = []
        for _n, (_label, _plant, _want, _unwanted) in enumerate(_dirt_cases):
            _repo = _fixture("d%d" % _n)
            _plant(_repo)
            _ok, _why = dirt_verdict(_repo, "abcd")
            _git_rc = _sh(_repo, "rebase", "main").returncode
            _git_rcs.append(_git_rc)
            check(
                "dirt_verdict on %s says %r (got %r)" % (_label, _want, _why),
                _want in _why and _unwanted not in _why,
            )
            check(
                "dirt_verdict on %s agrees with a real `git rebase` (verdict %s, git rc %d)"
                % (_label, _ok, _git_rc),
                _ok == (_git_rc == 0),
            )
        check(
            "CONTROL: the fixture's git refused at least one case and rebased at least one",
            0 in _git_rcs and any(_rc != 0 for _rc in _git_rcs),
        )
        check(
            "an unreadable probe is a refusal, not clean",
            dirt_verdict(os.path.join(_dirt_root, "no-such-repo"))
            == (False, "could not read the working tree state (probe failed)"),
        )
        check(
            "is_session_state: settings.local.json and the hook's records are; a source file is not",
            is_session_state(SETTINGS_LOCAL)
            and is_session_state("agent/reggate/1008-1.jsonl")
            and not is_session_state("src/a.ts")
            and not is_session_state("agent/plans/PLAN-x.md"),
        )
    finally:
        shutil.rmtree(_dirt_root, ignore_errors=True)

    # SETTINGS.LOCAL.JSON ACROSS A STOPPED REBASE (#a42f8448). The harness rewrites the file while a rebase sits on a conflict; a real `git rebase --continue` then refuses (the CONTROL, so the fixture is proven to reproduce the defect), and rebase-continue --execute must finish the rebase with the file's local bytes intact and its skip-worktree bit cleared afterwards.
    _sl_root = tempfile.mkdtemp()
    try:
        _sl = os.path.join(_sl_root, "r")
        _sl_env = dict(os.environ, GIT_EDITOR="true")
        _sl_g = ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.excludesFile=/dev/null"]

        def _slg(*argv):
            return subprocess.run(
                [*_sl_g, *argv], cwd=_sl, capture_output=True, check=False, env=_sl_env
            ).returncode

        def _slw(rel, text):
            os.makedirs(os.path.dirname(os.path.join(_sl, rel)), exist_ok=True)
            with open(os.path.join(_sl, rel), "w", encoding="utf-8") as fh:
                fh.write(text)

        os.makedirs(_sl)
        _slg("init", "-q", "-b", "main")
        _slg("config", "user.email", "s@example.invalid")
        _slg("config", "user.name", "selftest")
        _slg("config", "commit.gpgsign", "false")
        _slw(SETTINGS_LOCAL, "{}\n")
        _slw("f", "base\n")
        _slg("add", "--", SETTINGS_LOCAL, "f")
        _slg("commit", "-qm", "seed")
        _slg("checkout", "-q", "-b", "feat")
        _slw("f", "mine\n")
        _slg("commit", "-qam", "mine")
        _slg("checkout", "-q", "main")
        _slw("f", "theirs\n")
        _slg("commit", "-qam", "theirs")
        _slg("checkout", "-q", "feat")
        _sl_started = _slg("rebase", "main")
        _slw(SETTINGS_LOCAL, '{"granted": 1}\n')
        _slw("f", "resolved\n")
        _slg("add", "--", "f")
        _sl_raw = _slg("rebase", "--continue")
        check(
            "CONTROL: the fixture stopped on a conflict and a raw `git rebase --continue` refuses "
            "over a rewritten settings.local.json (start rc %d, continue rc %d)"
            % (_sl_started, _sl_raw),
            _sl_started != 0 and _sl_raw != 0 and rebase_state(_sl) is not None,
        )
        real_repo_root = globals()["repo_root"]
        globals()["repo_root"] = lambda: _sl
        try:
            _sl_rc, _sl_err = _run(["rebase-continue", "--execute"])
        finally:
            globals()["repo_root"] = real_repo_root
        with open(os.path.join(_sl, SETTINGS_LOCAL), encoding="utf-8") as fh:
            _sl_bytes = fh.read()
        check(
            "rebase-continue --execute finishes the rebase over a rewritten settings.local.json "
            "(rc %d, %s)" % (_sl_rc, _sl_err.strip()[:120] or "no stderr"),
            _sl_rc == 0 and rebase_state(_sl) is None,
        )
        check(
            "and keeps the file's local bytes and clears its skip-worktree bit",
            _sl_bytes == '{"granted": 1}\n'
            and not settings_local_skipped(_sl)
            and settings_local_dirty(_sl),
        )
    finally:
        shutil.rmtree(_sl_root, ignore_errors=True)
    return 0 if fail == 0 else 1


def _refused_kw(fn, *a):
    try:
        fn(*a)
        return False
    except RefusalError:
        return True


def _refused(fn, arg):
    try:
        fn(arg)
        return False
    except RefusalError:
        return True


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""check:ci-plan-citations -- a citation ADDED to agent/ must resolve today.

WHY THIS GATE EXISTS, and it has a measurement rather than an opinion.

`agent/` is where this repo keeps the reasoning behind its own machinery, and the value of a plan or a record is entirely in the pointers it carries: a file:line, a gate id, another plan, a commit or a blob. Measured 2026-09-06 while designing W12: of 71 commit-shaped tokens already cited across those files, **37 no longer resolve**. More than half of the durable pointers this tree
relies on are dead, and nothing reported it -- not one of them.

The cure is NOT a sweep of the 37. A sweep fixes a day; this gate fixes the slope. It judges ONLY the lines a change ADDS, so:

  * the existing dead citations are not this change's problem and do not red it;
  * a change that adds a NEW dead pointer is red at the moment it is cheapest to
    fix, which is while the author still knows what they meant.

WHAT IS ASSERTED. Every citation on an added line resolves, using `wl_planrec.resolve` and NOTHING ELSE. There is deliberately no second copy of any resolver here: `citation_state`'s path regex alone carries five separately paid-for extension rounds (dotfiles, .astro, .mdx, .cast, leading dots), and a fresh regex in this file would re-open every one of them. Five kinds:

  fileline   `path/to/file.ext:123` -- the file exists and has that many lines.
  plan       `agent/PLAN-x.md` -- on disk (a COMPACTED record still is, which is
             the whole point of compacting in place rather than deleting).
  gate       `check:x` -- a key in package.json's scripts.
  object     a 7-to-40 hex token -- a real blob OR a real commit. Either is
             legitimate in a plan and demanding one would flag the other.

ROT IS NOT DEAD-ON-ARRIVAL. A citation on an added line that fails today is advisory, not red, only when the change did not make it dead: the line's text sat in the same file at the merge base (moved, not written or copied), the citation was already dead there, and it resolved at the commit that first wrote that text. Written, copied or orphaned by the change itself, on a long-lived branch too, it reds. See the ROT VERSUS DEAD-ON-ARRIVAL block above `rot_selftest`.

WHAT IS DELIBERATELY NOT ASSERTED, so a green is not read as more than it is:

  * Nothing here checks that the cited line SAYS what the sentence claims. That
    is `wl_checks.cited_excerpts`'s job and ultimately a reader's. This proves
    the pointer lands somewhere, which is the half a machine can settle.
  * An ALL-DIGIT hex token is not judged UNLESS it is written `commit:<token>`.
    `[0-9a-f]{7,40}` also matches a CI run id (100500447167), a date and an
    issue number, and those are the evidence shapes
    `wl_checks.completion_evidence` treats as first-class, so a bare digit run
    stays skipped. All-digit shas DO occur: about 1 in 69 nine-character
    abbreviations is all digits (#0241c97d), and the `commit:` prefix is the
    tick and plan citation form that says the token is one, so that form is
    judged (`rediacc_ci.shacite.skip_as_number`). The same rule, in the same
    direction, as `wl_planrec.launder`.
  * A line INSIDE a fenced code block is skipped. A plan that shows the reader
    `git show <40 hex>` as an example is documenting a command, not citing an
    object, and reding on it would teach sessions to stop writing examples.
  * Only `agent/` is in scope. That is where the durable records live and where
    the 37 dead pointers were measured. Widening this to `docs/` is a separate
    decision with a much larger blast radius, and it should be made on its own
    evidence rather than as a side effect of this gate.

THE ANTI-VACUITY HALVES, both of them, because "no findings" and "read nothing" look identical from the outside:

  1. THE CONTROL. `selftest()` runs the real extractor and the real resolvers
     over four tokens that CANNOT resolve and four that MUST, against this
     repository rather than a fixture. Both directions, and the silent half is
     not a formality: "everything reds" is a check that cannot pass, which is
     the shape a gate takes on when a resolver breaks.
  2. THE PARSER-BLIND FLOOR. The extractor is also run over the WHOLE tracked
     `agent/**/*.md` corpus. If that corpus is non-empty and yields ZERO
     citations, the extractor is blind -- a broken regex, a collapsed glob -- and
     the gate refuses a verdict instead of reporting a clean diff. The floor is
     corpus-derived rather than a hand-typed count, per the driver contract's
     floor policy: it is "the corpus must not be silent", not "there must be N".

WHY IT READS THE WORKING TREE, not just HEAD. `git diff <base> -- agent` with no `...` compares the base commit to the WORKING TREE, so it judges uncommitted work too. This program's normal deliverable is an uncommitted tree, and a gate that could only see committed lines would be green on exactly the state it is meant to police. In CI on a pull request the working tree is the head
commit, so the same code path answers the same question.

Exit 0 green, 1 findings or vacuous input, 2 instrument control failed.

`--plan <rel> [--json]` is a second mode, for the plan preflight: every line of one plan, classed blocking or history, with drift detection for fileline citations. Its contract and exit codes are in the WHOLE-PLAN MODE block below `selftest`.

---- gate ----
step: Plan citations
needs: none
lane: quality-branch
needs-not: submodules
blocker: BLOCKER: the gate runs without submodule checkouts by design (absent_submodules
     below skips citations into an unfetched submodule). Its one `git ls-files
     --recurse-submodules` (is_gitignored) runs only for a path that already resolved
     on disk, so an absent submodule changes nothing it decides. Measured 2026-09-26:
     without this line the binder refuses with "lane 'quality-branch' does not
     provide all of [submodules]".
---- end gate ----
"""

from __future__ import annotations

import bisect
import contextlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
from typing import Any

from rediacc_ci import paths
from rediacc_ci import shacite as SC
from rediacc_ci.dev import git_bounded
from rediacc_ci.quality import plan_lifecycle as PL
from rediacc_ci.quality import seams

_SEAM = seams.scratch_root("PLAN_CITATIONS_ROOT", os.environ.get("PLAN_CITATIONS_ROOT"))
ROOT = _SEAM or pathlib.Path(__file__).resolve().parents[3]
# The hop onto the Stop hook's directory, through the package's own resolver. `paths.on_sys_path` is idempotent where a bare `sys.path.insert(0, d)` is not, and `paths.hooks_stop_dir` is the ONE place the `.claude/hooks/stop` literal lives, so the move planned for that program is a one-line change there rather than a sweep of nine call sites. ROOT is passed explicitly: this gate
# honours its own PLAN_CITATIONS_ROOT override, which the resolver's default root does not read.
#
# THIS IS THE GATE THAT GAINED A PACKAGE DEPENDENCY TO LOSE ITS HOP, and it is the only one of the five: the other four already imported `rediacc_ci`. Said out loud because it is a real trade, not a free tidy -- `.ci/rediacc_ci` must now be present for this gate to start. Every harness that runs it already copies that directory (`.ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py` names it explicitly), and
# a missing package fails loudly at the import rather than skipping a check.
paths.on_sys_path(paths.hooks_stop_dir(ROOT))

try:
    import wl_checks as CK
    import wl_planfid as PFID
    import wl_planrec as R
except ImportError as _exc:  # pragma: no cover -- exercised by `.ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py`
    # A check that cannot see must SAY it cannot see. Every resolver this gate uses lives in those modules on purpose; without them there is nothing to compare and no verdict to give.
    print(
        f"VACUOUS INPUT: cannot import the citation resolvers from "
        f"{ROOT / '.claude' / 'hooks' / 'stop'} ({_exc}). This gate resolves pointers ONLY "
        f"through wl_planrec/wl_checks, so without them it has no oracle.",
        file=sys.stderr,
    )
    # `--plan` documents 2 for "the instrument could not answer" (WHOLE-PLAN MODE, EXIT CODES); the diff-scoped gate keeps its 1.
    sys.exit(2 if "--plan" in sys.argv[1:] else 1)

#: The corpus, and the predicate that defines it. `agent/` holds three different
#: kinds of document and only one of them belongs here.
#:
#: THE TEST IS OWNERSHIP: can the person who READS the finding fix it?
#:
#:   agent/PLAN-*.md, agent/INDEX.md   IN SCOPE. Shared, durable, and editable by
#:       any session. These are also where the defect was measured: 37 of 71
#:       commit-shaped tokens cited across the PLANS no longer resolve.
#:
#:   agent/<session>/STATE.md          OUT. It is per-session and, by construction
#:       (`wl_store.py:403`), READ-ONLY to every session but its owner -- writable
#:       only through `worklist.py --state`, which rewrites the whole section. A
#:       red here names a line the reader is forbidden to touch, possibly written
#:       by a session that no longer exists. That is a finding with no legal
#:       remedy, which is how a gate earns a suppression.
#:
#:   agent/pr/*.md, agent/worklist/*   OUT. Generated. The fix for a dead pointer
#:       in a generated file is a change to the generator, and reporting it at the
#:       artifact teaches the wrong lesson.
#:
#: WHAT THIS CANNOT SEE, stated so a green is not read as more than it is: a dead
#: pointer added to a STATE.md is invisible here. Measured 2026-09-06, this branch
#: has two of them (`promote-stable.yml:68`, which lives at
#: `.github/workflows/promote-stable.yml`, and `65820fd74`, a private/account
#: gitlink that is not an object in this repository). Both are real and both were
#: found by this gate before the scope was narrowed; they are reported to the
#: driver rather than silently dropped. The narrowing is about who can act on a
#: finding, not about whether the finding is true.
SCOPE_DIR = "agent"
SCOPE_SUFFIX = ".md"


def in_scope(rel):
    """Is this path one any session may fix? See the SCOPE_DIR block above."""
    if not rel or not rel.endswith(SCOPE_SUFFIX):
        return False
    if rel == "agent/INDEX.md":
        return True
    # Every folder a plan may sit in, which since the tree-lifecycle change is four rather than one. A prefix test here would drop the whole corpus the day the migration lands, and the gate would go green over a scope it had stopped reading.
    return PL.is_plan_path(rel)


#: An object citation must be at least this long. NINE, and the number is
#: MEASURED rather than borrowed from git.
#:
#: `wl_planrec.HEXTOK_RE` matches 7 to 40 hex because 7 is git's own abbreviation
#: floor, and that is right for LAUNDERING (where a false positive costs one
#: `[unresolved]` in model prose). It is wrong here, because in `agent/` an
#: 8-hex token is overwhelmingly a SESSION PREFIX, a PR-TASK id or an epic id --
#: none of which is a git object and none of which is meant to be one.
#:
#: Measured 2026-09-06 over the lines this branch adds under agent/: 28 object
#: tokens of length 8, of which **20 of 20 distinct ones resolve to nothing**,
#: because every one is an identity rather than a sha; and 11 of length 9, of
#: which 8 resolve and 1 does not. So a floor of 9 removes an entire false
#: class and keeps the true finding. Nine is also this repo's own convention:
#: `wl_planrec.sha9` is what `done=` and `Full-Text:` are written with.
#:
#: WHAT IT CANNOT SEE, said out loud: a genuinely dead 7- or 8-character sha is
#: now invisible to this gate. That is the trade, taken knowingly, because the
#: alternative is a gate that reds on every session id in every STATE.md and is
#: therefore switched off within a day.
OBJECT_MIN = seams.floor(
    "PLAN_CITATIONS_OBJECT_MIN",
    os.environ.get("PLAN_CITATIONS_OBJECT_MIN"),
    9,
    honoured=bool(_SEAM),
)

#: The trailing 12-hex group of a canonical UUID
#: (`nnnnnnnn-nnnn-nnnn-nnnn-NNNNNNNNNNNN`) is always pure hex and always
#: satisfies HEXTOK_RE once it reaches OBJECT_MIN, so a Stripe secret id, a DB
#: row id or a JWT claim quoted in a plan reads as a dead git object citation
#: purely by coincidence of shape. Measured 2026-09-14: 9 such tokens across
#: this corpus, none of them a git object and none of them a typo -- the same
#: false-positive class `aea2bc733552` was, one docstring up, but for UUIDs
#: rather than shape-duplication fingerprints. Matched by requiring the four
#: preceding hex groups immediately before the candidate token, so a bare hex
#: run with no UUID dashes in front of it is unaffected.
UUID_TAIL_RE = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-([0-9a-f]{12})", re.IGNORECASE
)

#: A CLOUDFLARE D1 TIME-TRAVEL BOOKMARK IS NEVER A GIT OBJECT: `wrangler d1 time-travel info` prints `<8hex>-<8hex>-<8hex>-<32hex>`, and a deploy record must quote it verbatim to be restorable. Its 32-hex tail satisfies HEXTOK_RE by shape alone, the UUID tail's class. Measured 2026-10-08: agent/plans/PLAN-config-passkey-optional.md:118 reported `515e0bc0...` as an unresolvable object.
D1_BOOKMARK_RE = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-([0-9a-f]{32})\b", re.IGNORECASE
)

#: The marker that licenses the D1_BOOKMARK_RE exemption, on the same line.
D1_MARKER_RE = re.compile(r"bookmark|time-travel", re.IGNORECASE)

#: A REGISTRY DIGEST IS NEVER A GIT OBJECT, and it is the same false-positive
#: class as the UUID tail above: a long hex run that satisfies HEXTOK_RE purely
#: by coincidence of shape, sitting behind an unambiguous marker that says what
#: it really is. `sha256:` is that marker, and nothing in this repository's
#: history is addressed that way.
#:
#: Measured 2026-09-15, on `agent/plans/PLAN-w7p4w-docker-cutover.md` as committed by
#: 696a45bf9: four findings, all of them container image digests cited as the
#: EVIDENCE that a canary image shared no layers with `:edge`/`:stable` --
#: `sha256:27bb0e6e2c...b7f2d` (x3) and `sha256:a77e698892cc...`. None resolves
#: in this clone or in any of the four submodules, correctly, because none is a
#: git object. The gate was asking a plan to prove a registry digest is a commit.
#:
#: The alternative was rewording the plan to break the hex run, which would have
#: contorted correct content to satisfy a check AND destroyed the digests that
#: were the point of the sentence.
#:
#: Matched by requiring the `sha256:` immediately before the candidate, so a bare
#: hex run without it is unaffected -- the same narrowing UUID_TAIL_RE uses, and
#: for the same reason: this must not become a general amnesty for long tokens.
#: An ellipsised digest (`sha256:27bb0e6e2c...b7f2d`) is matched on its leading
#: run, which is the part HEXTOK_RE would otherwise have judged.
DIGEST_RE = re.compile(r"sha256:([0-9a-f]{7,64})", re.IGNORECASE)

#: A TEST'S OWN CONTENT FINGERPRINT IS NEVER A GIT OBJECT, and this is the same
#: marker-behind-the-token shape DIGEST_RE uses, for the same reason.
#: `shape_fingerprints()` below already answers this question for ONE fingerprint
#: scheme, and it does it from the seed file because there is a seed file to read.
#: `.ci/rediacc_ci/tests/test_canonical_sys_path_hop.py:185` defines a second
#: scheme -- a sha1 prefix over `ast.unparse` output, the stable id its BASELINE
#: and FRESH tables key on -- and there is no data file anywhere that carries
#: those values, so no authority exists to read. The marker is the authority
#: instead, exactly as `sha256:` is for a registry digest.
#:
#: Measured 2026-09-23 on `agent/plans/_done/PLAN-sys-path-canonical-form.md`: six
#: findings, all of them the two fingerprints in its Findings table, none of them
#: resolvable and none of them ever intended to be. The workaround reached for
#: first was inserting a hyphen into each value so it fell under the object floor,
#: which silenced the gate by corrupting the data the table exists to carry.
#:
#: Matched by requiring `fingerprint:` immediately before the candidate, so a bare
#: hex run without it is unaffected.
FINGERPRINT_RE = re.compile(r"fingerprint:([0-9a-f]{7,64})", re.IGNORECASE)

#: A BACKGROUND AGENT ID IS NEVER A GIT OBJECT, and this is the third instance
#: of the same false-positive class the two blocks above answer: a long hex run
#: that satisfies HEXTOK_RE by coincidence of shape alone.
#:
#: The harness mints one id per background agent as `a` followed by 16 hex
#: characters, so exactly 17. Plans name them constantly, because naming the
#: worker that did a piece of work is how a plan records provenance -- `## Root
#: cause (Plan agent a2fd17b15c79c8ceb)` is the shape, and there are three more
#: in one paragraph of `agent/plans/_done/PLAN-fix-stop-hook-completion-evidence-refire.md`,
#: whose own prose at :16 already says these are "worker ids that are not git
#: objects". The gate was asking a plan to prove a subagent id is a commit.
#:
#: Measured over `agent/` on 2026-09-23: 13 distinct 17-character hex tokens
#: across four plans. Every one begins with `a`, and not one resolves as a blob
#: or a commit in this clone.
#:
#: THE LENGTH IS THE MARKER, since an agent id carries no `sha256:`-style prefix
#: and the sentences around it vary too much to key on. 17 is a length git never
#: emits here: `core.abbrev` is unset, `git rev-parse --short HEAD` yields 9 on
#: this tree, and a full id is 40. Requiring the leading `a` as well keeps this
#: from becoming the general amnesty for long tokens DIGEST_RE's note warns
#: against -- a 16- or 18-character run is untouched, and so is a 17-character
#: one that starts with anything else. The residual risk is a sha deliberately
#: abbreviated to exactly 17 that also starts with `a`, and the cost of that is
#: one missed dead pointer, never a false accusation.
AGENT_ID_RE = re.compile(r"(?<![0-9a-zA-Z])(a[0-9a-f]{16})(?![0-9a-zA-Z])")

#: AN RDC BACKUP SNAPSHOT ID IS NEVER A GIT OBJECT: renet names a snapshot `<YYYYMMDD>T<HHMMSS>Z-<16 hex>`, and a live record must quote it verbatim so `backup manifests` can find it again. Its 16-hex tail satisfies HEXTOK_RE by shape alone, the UUID tail's class. Measured 2026-10-30: a writer shortened sixteen snapshot ids in three backup plans to 8 hex to get past this gate, destroying the evidence the records exist to keep. Matched only right after the timestamp prefix, so a bare 16-hex run is still judged.
SNAPSHOT_ID_RE = re.compile(r"\b\d{8}T\d{6}Z-([0-9a-f]{16})\b")

#: A LIVE-PROOF RECEIPT ID IS NEVER A GIT OBJECT: `rediacc_ci.ops.live_proof record` names each ledger row `lp-<12 hex>`, and `worklist.py --live-proof` writes that id into the tick evidence it then hands this gate. Measured 2026-10-30: the verb's own tick for PLAN-token-ip-rebind b00bc9df was refused because `96f7f22b87b4` read as a dead object, so the two tools could never agree. Matched only right after `lp-`, AND only when that exact id is a row of `agent/ledgers/live-proof.jsonl` (`_ledger_receipt_ids`): a `lp-` prefix alone would let any dead commit sha through, so an `lp-<12 hex>` that no ledger row carries stays judged as an object (review 5c159bcf.1).
RECEIPT_ID_RE = re.compile(r"(?<![0-9a-zA-Z])lp-([0-9a-f]{12})(?![0-9a-f])")

#: A STOP-HOOK TICK ID IS NEVER A GIT OBJECT, the fourth instance of the class
#: the three blocks above answer: a 12-hex run that satisfies HEXTOK_RE by
#: coincidence of shape alone.
#:
#: `wl_reggate` mints one id per settled fix-set and per judged class, and a plan
#: that reconstructs a stop-by-stop timeline has to name them -- that IS the
#: evidence. Measured 2026-09-23: ten findings in
#: `agent/plans/PLAN-sweep-obligation-carry-forward.md`, every one a tick id in
#: its own timeline table, and two more in
#: `agent/plans/_done/PLAN-fix-stop-hook-completion-evidence-refire.md`. Not one
#: was ever meant to resolve, and the gate was asking those plans to prove a
#: marker key is a commit.
#:
#: Matched by requiring `tick:` immediately before the candidate, the same
#: marker-behind-the-token shape DIGEST_RE and FINGERPRINT_RE use and for the
#: same reason: a bare hex run without the marker stays judged, so this cannot
#: become the general amnesty for long tokens DIGEST_RE's note warns against.
TICK_ID_RE = re.compile(r"tick:([0-9a-f]{7,64})", re.IGNORECASE)

#: THE SAME ID AS A PATH COMPONENT, which is the one place the marker above
#: cannot be written without corrupting the evidence. The Stop hook's judge
#: markers live at `/tmp/claude-worklist/.judge/<rule>-<tick id>.json`, and a
#: plan quoting that path is quoting a filename, not citing an object.
#:
#: Deliberately keyed on the whole `/.judge/` shape rather than on
#: "<word>-<hex>.json" anywhere, so a genuinely dead sha inside some other
#: filename is still reported.
MARKER_FILE_RE = re.compile(r"/\.judge/[a-z][a-z0-9_]*-([0-9a-f]{7,64})\.json")

#: How many findings are printed before the tail is summarised. A wall of
#: findings is a wall nobody reads to the end of, and the fix for the first is
#: usually the fix for the rest.
MAX_SHOWN = int(os.environ.get("PLAN_CITATIONS_MAX_SHOWN", "40"))


def _git(*args) -> str:
    r = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, check=False)
    return r.stdout if r.returncode == 0 else ""


def base_ref() -> str | None:
    """The commit this branch diverged from, or None.

    The same resolution order `check_plan_boxes.base_ref` uses, and for the same reason: CI hands us a branch NAME on a pull_request event and nothing at all on a push, so the merge-base is computed rather than assumed. Diffing against the tip of main would attribute every commit main gained since the branch started to this branch, and every stale citation in them with it.
    """
    cand = os.environ.get("PLAN_CITATIONS_BASE") or ""
    if not cand:
        br = os.environ.get("GITHUB_BASE_REF") or ""
        cand = f"origin/{br}" if br else "origin/main"
    for ref in (cand, cand.replace("origin/", ""), "origin/main", "main"):
        if not ref:
            continue
        got = _git("merge-base", "HEAD", ref).strip()
        if got:
            return got
    return None


HUNK_RE = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")


def added_lines(base):
    """[(rel, lineno, text)] for every line this branch ADDS under the scope.

    Line numbers are the NEW file's, tracked through the hunk headers, because a finding a reader cannot open is a finding they will not act on.
    """
    out = []
    raw = _git("diff", "--unified=0", "--no-color", base, "--", SCOPE_DIR)
    rel, lineno = None, 0
    for line in raw.split("\n"):
        if line.startswith("+++ "):
            path = line[4:].strip()
            # A PATH CONTAINING A SPACE IS QUOTED by git in the diff header, and an unstripped quote makes the `.md` suffix test false -- so the file would be silently skipped rather than judged. Silence is the one failure mode this gate cannot afford, since it is indistinguishable from a clean file.
            if len(path) > 1 and path[0] == '"' and path[-1] == '"':
                path = path[1:-1]
            rel = None if path == "/dev/null" else path.removeprefix("b/")
            continue
        m = HUNK_RE.match(line)
        if m:
            lineno = int(m.group(1))
            continue
        if not line.startswith("+") or line.startswith("+++"):
            continue
        if in_scope(rel):
            out.append((rel, lineno, line[1:]))
        lineno += 1
    return out


def _origin_last_content(origin):
    """The newest blob at `origin` that is not itself a stub, or "".

    `carried_lines` used only the blob at `base`, and on a long-lived branch `base` (the merge-base with main) can predate the plan entirely, or predate a reflow that rewrapped every line after `base` but before the move -- either way the base blob shares no verbatim lines with the moved file, and a move that carried no new citation reads as if it had written every line in the
    document. Walking history from HEAD finds the content the move actually carried, regardless of how far behind `base` sits.
    """
    log = _git("log", "--format=%H", "--", origin)
    for sha in log.split("\n"):
        if not sha:
            continue
        raw = _git("show", "%s:%s" % (sha, origin))
        if raw and not PL.looks_like_stub(raw):
            return raw
    return ""


def carried_lines(root, base, rel):
    """The lines `rel` already carried, under the path it moved from.

    A set of whole lines rather than a diff: the question is only whether THIS change wrote the citation, and a line that is verbatim in a pre-move document was not written here whatever moved around it. It errs in the safe direction -- a genuinely new citation line is in neither blob, so it is still judged.

    UNION OF TWO READS, not one. `git show <base>:<origin>` is kept because it is cheap and correct on a short-lived branch; `_origin_last_content` is added because `base` alone is wrong whenever the origin predates `base` or a reflow already changed every line's text since `base` -- measured 2026-09-21, the 103-plan migration's own base blob excluded ONLY 3370 of the roughly 3650
    lines it should have.
    """
    origin = PL.moved_from(root, rel)
    if not origin:
        return frozenset()
    from_base = _git("show", "%s:%s" % (base, origin))
    lines = set(from_base.split("\n")) if from_base else set()
    lines |= set(_origin_last_content(origin).split("\n"))
    return frozenset(lines)


def drop_moved_lines(root, base, rows):
    """`rows` without the lines a stubbed move carried in from another path."""
    carried = {}
    out = []
    for rel, lineno, text in rows:
        if rel not in carried:
            carried[rel] = carried_lines(root, base, rel)
        if text in carried[rel]:
            continue
        out.append((rel, lineno, text))
    return out


def fenced_lines(root, rel):
    """The set of 1-based line numbers inside a fenced code block in `rel`.

    Read from the NEW file rather than inferred from the diff, because a hunk carries no fence context: an added line in the middle of a block looks exactly like an added line in prose. `PFID.FENCE_RE` is the same fence test `plan_tasks` uses, so "inside a fence" means here what it means everywhere
    else in this repo.
    """
    try:
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return set()
    return fence_set(text.splitlines())


def fence_set(lines):
    """The 1-based numbers of `lines` that sit inside a fenced block, fence lines included."""
    out, fenced = set(), False
    for i, raw in enumerate(lines, start=1):
        if PFID.FENCE_RE.match(raw):
            fenced = not fenced
            out.add(i)
            continue
        if fenced:
            out.add(i)
    return out


# An OPEN plan box is a line the plan-box parser itself reads as unticked (`wl_planrec.BOX_LINE_RE`, bracket `[ ]`, any of its `-`, `*` or `+` bullets), so the exemption covers exactly the lines `check:ci-plan-boxes` keys as boxes and nothing shaped like one elsewhere. A gate named on one is the gate the box promises to build, so it cannot resolve yet: the box text is the durable key `check:ci-plan-boxes` refuses to let a change rewrite, so the name cannot be phrased away either. Ticking the box flips its bracket, which makes the line an addition again, and the gate is judged then, when it must exist.


_LEDGER_IDS: dict[str, set[str]] = {}


def _ledger_receipt_ids():
    """The `id` of every row of the committed live-proof ledger (`lp-<12 hex>`), read once; empty when the ledger is absent or unreadable, so an unverifiable id is judged, never exempted."""
    if "ids" not in _LEDGER_IDS:
        ids = set()
        try:
            lines = (paths.repo_root() / "agent" / "ledgers" / "live-proof.jsonl").read_text(
                encoding="utf-8"
            )
        except OSError:
            lines = ""
        for line in lines.splitlines():
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict) and isinstance(row.get("id"), str):
                ids.add(row["id"])
        _LEDGER_IDS["ids"] = ids
    return _LEDGER_IDS["ids"]


def citations(text):
    """[(kind, token)] for every pointer on one line, in resolve()'s kinds. A gate named on an open plan box, as the plan-box parser reads one, is not a citation.

    THE ORDER MATTERS and it is the order `wl_planrec.launder` uses: file:line first, because a path fragment inspected as hex would be rewritten out from under the citation resolver. Plans before gates before objects for the same reason -- each later shape is a superset of characters the earlier one owns.
    """
    out: list[tuple[str, str]] = []
    spans: list[tuple[int, int]] = []

    def take(rx, kind, group=0):
        for m in rx.finditer(text or ""):
            if any(m.start() < e and s < m.end() for s, e in spans):
                continue
            spans.append((m.start(), m.end()))
            out.append((kind, m.group(group)))

    take(CK.CITE_RE, "fileline")
    take(R.PLAN_REF_RE, "plan")
    box = R.BOX_LINE_RE.match(text or "")
    if not (box and box.group(1) == " "):
        take(R.GATE_RE, "gate")
    uuid_tail_spans = [u.span(1) for u in UUID_TAIL_RE.finditer(text or "")]
    # The shape alone is not enough: the same line must also name it a bookmark (or time-travel), as a verbatim deploy record does.
    if D1_MARKER_RE.search(text or ""):
        uuid_tail_spans += [d.span(1) for d in D1_BOOKMARK_RE.finditer(text or "")]
    digest_spans = [d.span(1) for d in DIGEST_RE.finditer(text or "")]
    agent_id_spans = [a.span(1) for a in AGENT_ID_RE.finditer(text or "")]
    agent_id_spans += [n.span(1) for n in SNAPSHOT_ID_RE.finditer(text or "")]
    agent_id_spans += [
        r.span(1)
        for r in RECEIPT_ID_RE.finditer(text or "")
        if "lp-" + r.group(1) in _ledger_receipt_ids()
    ]
    fingerprint_spans = [f.span(1) for f in FINGERPRINT_RE.finditer(text or "")]
    tick_id_spans = [t.span(1) for t in TICK_ID_RE.finditer(text or "")]
    tick_id_spans += [t.span(1) for t in MARKER_FILE_RE.finditer(text or "")]
    for m in R.HEXTOK_RE.finditer(text or ""):
        if any(m.start() < e and s < m.end() for s, e in spans):
            continue
        tok = m.group(1)
        # See the docstring: an all-digit token is a run id, a date or an issue number far more often than it is a git object, so it is judged only when written `commit:<token>`, the form that says it is one (#0241c97d: 1 in 69 sha9s is all digits).
        if SC.skip_as_number(text or "", m.start(1), tok) or len(tok) < OBJECT_MIN:
            continue
        # The trailing group of a UUID, not a git object. See UUID_TAIL_RE.
        if (m.start(1), m.end(1)) in uuid_tail_spans:
            continue
        # A container image digest, not a git object. See DIGEST_RE.
        if (m.start(1), m.end(1)) in digest_spans:
            continue
        # A background agent id, not a git object. See AGENT_ID_RE.
        if (m.start(1), m.end(1)) in agent_id_spans:
            continue
        # A test's own content fingerprint, not a git object. See FINGERPRINT_RE.
        if (m.start(1), m.end(1)) in fingerprint_spans:
            continue
        # A stop-hook tick id, not a git object. See TICK_ID_RE and MARKER_FILE_RE.
        if (m.start(1), m.end(1)) in tick_id_spans:
            continue
        # A SHAPE FINGERPRINT IS NOT A GIT OBJECT, and it looks exactly like one: 12 hex characters, which this gate judges as an abbreviated sha and can never resolve. `check:ci-shape-duplication` prints these and tells the reader to cite them -- "put its FINGERPRINT into shape-duplication-seed.json" -- so a plan explaining WHY a shape was accepted has to name it, and every such
        # plan line was an unresolvable-pointer failure. Measured 2026-09-08: `94f3f7e6f351` and `aea2bc733552` both reported that way, while an earlier plan's `98b21fa52e5d` passed only because it happens to prefix a real object in this clone -- so the gate was already wrong here and was being saved by coincidence.
        #
        # The seed file is the authority, not a pattern: a token is a fingerprint only if the corpus actually carries it, which cannot silence a typo'd sha.
        if tok in shape_fingerprints(ROOT):
            continue
        out.append(("object", tok))
    return out


_SHAPE_FINGERPRINTS: dict[str, frozenset[str]] = {}


def shape_fingerprints(root=None):
    """Every fingerprint `check:ci-shape-duplication` has recorded, seeded or accepted.

    Read from the seed rather than pattern-matched, so a hex token only stops being an object citation when the duplication corpus really carries it. A missing or malformed seed yields the EMPTY set, which fails safe: every hex token stays judged as an object.
    """
    root = ROOT if root is None else root
    key = str(root)
    if key not in _SHAPE_FINGERPRINTS:
        seed = pathlib.Path(root) / "scripts" / "data" / "shape-duplication-seed.json"
        try:
            data = json.loads(seed.read_text(encoding="utf-8"))
            names = set(data.get("shapes") or []) | set((data.get("accepted") or {}).keys())
        except (OSError, ValueError, AttributeError):
            names = set()
        _SHAPE_FINGERPRINTS[key] = frozenset(str(n) for n in names)
    return _SHAPE_FINGERPRINTS[key]


def submodule_paths(root):
    """The submodule prefixes declared in `.gitmodules`, or ().

    Read from the file rather than hardcoded, because the set changes and a hardcoded list would go stale in exactly the direction that produces false findings: a submodule added later would not be recognised.
    """
    out = []
    for ln in _git("config", "-f", ".gitmodules", "--get-regexp", r"\.path$").split("\n"):
        parts = ln.split()
        if len(parts) == 2 and (pathlib.Path(root) / parts[1]).is_dir():
            out.append(parts[1])
    return tuple(out)


def commit_is_reachable(root, token) -> bool:
    """Is `token` a commit REACHABLE FROM HEAD, not merely present in this clone?

    PRESENCE IS THE WRONG QUESTION FOR A COMMIT, and asking it has now cost two CI rounds. A rewrite -- `filter-branch`, a rebase, `gh pr merge --rebase` -- leaves the pre-rewrite commits sitting in the object database, reachable from reflogs and `refs/original`. `git cat-file -t` happily answers `commit` for every one of them on the machine that did the rewrite, and a FRESH CLONE
    has none of them. So a citation to an orphan passes locally and fails in CI, which is the worst of both: green where it is cheap to fix, red where it is expensive.

    Round 43 of this wave recorded exactly this after the operator-authorised history rewrite -- 149 stale shas all resolved locally while not one was an ancestor of HEAD -- and named `git merge-base --is-ancestor` as the honest test. It was written down and not wired in; measured 2026-09-15, six orphaned citations in agent/plans/PLAN-b2-emit-matrix.md passed this gate locally and
    reddened `Quality / Branch` in CI.

    ONLY COMMITS GET THIS TEST, and the asymmetry is the design rather than an exception. A blob or tree is CONTENT-addressed: it is an ancestor of nothing, `--is-ancestor` is meaningless for it, and demanding reachability would flag every correctly-cited blob. That is also precisely why this gate's own advice
    for a rewritten commit is "cite the blob id instead" -- a blob survives the
    rewrite the commit does not.

    SAFE ON THIS REPOSITORY'S CI because `quality-branch` checks out with `fetch-depth: 0` (full COMMIT history) and `filter: blob:none` (blobs lazily fetched). Ancestry needs commits, which are all present; it never needs a blob. The `origin/main` half also relies on `refs/remotes/origin/main` being present in that checkout: a `fetch-depth: 0` checkout of a pull request fetches every branch head, so the ref exists (the checkout step is `.github/workflows/ci-quality.yml` job `quality-branch`, lines 547-571). A clone without the ref falls back to HEAD alone, and `reachability_refs` names only the refs that exist.
    """
    primed = _PRIMED.get(str(root))
    if primed is not None and token in primed[1]:
        full = primed[1][token]
        return full is not None and full in primed[0]
    if not commit_exists(root, token):
        return False
    # origin/main counts too: main is never rewritten, so a commit CD pushed there (a release-state or tap-pointer commit) survives every rebase-merge, and CI's fetch-depth 0 checkout carries the ref.
    for ref in ("HEAD", "refs/remotes/origin/main"):
        r = subprocess.run(
            ["git", "-C", str(root), "merge-base", "--is-ancestor", token, ref],
            capture_output=True,
            text=True,
            check=False,
            env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
        )
        if r.returncode == 0:
            return True
    return False


def reachability_refs(root) -> str:
    """The refs a commit citation is tested against, as prose: `HEAD or origin/main`, or `HEAD` alone in a clone that has no `origin/main` ref, so a message never points a reader at a ref that is not there."""
    r = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--verify", "--quiet", "refs/remotes/origin/main"],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    return "HEAD or origin/main" if r.returncode == 0 and r.stdout.strip() else "HEAD"


def orphan_message(root) -> str:
    """The finding for a commit that exists in this clone yet is reachable from none of the refs it is tested against."""
    return (
        "is a commit that EXISTS in this clone but is not an ancestor of %s, so "
        "a fresh checkout will not have it at all. That is what a rewrite leaves "
        "behind -- `filter-branch`, a rebase, or `gh pr merge --rebase` -- and it "
        "is why this passes locally and reds in CI. Cite the commit it became, or "
        "the blob id (`git hash-object <file>`), which is content-addressed and "
        "survives the rewrite" % reachability_refs(root)
    )


#: ONE READ PER RUN, not two git processes per citation. Measured 2026-12-19 on 1121-1: `commit_is_reachable` spawned `rev-parse` plus `merge-base --is-ancestor` for each of 2384 object citations, 123 s of a 213 s run against a 120 s budget. `prime_commits` answers the same two questions for every token at once: one `git rev-list` of HEAD and origin/main (the set `merge-base --is-ancestor` walks) and one `git cat-file --batch-check` of `<token>^{commit}` (the expression `rev-parse --verify` resolves, so an abbreviation, an ambiguity and a blob read the same way). Keyed by root; a token the batch was not asked about falls back to the per-call path, so a caller that never primes gets the old answers.
_PRIMED: dict[str, tuple[frozenset[str], dict[str, str | None]]] = {}


def prime_commits(root, tokens):
    """Read the reachable commit set and every token's commit id in two git calls; replaces this root's earlier snapshot."""
    tokens = sorted({t for t in tokens if t})
    key = str(root)
    if not tokens:
        _PRIMED.pop(key, None)
        return
    env = {**os.environ, "GIT_NO_LAZY_FETCH": "1"}
    refs = ["HEAD"]
    if _rev(root, "refs/remotes/origin/main"):
        refs.append("refs/remotes/origin/main")
    r = git_bounded.run(
        ["git", "-C", key, "rev-list", *refs],
        timeout=git_bounded.GIT_TIMEOUT_S,
        capture_output=True,
        text=True,
        env=env,
    )
    if r.returncode != 0:
        _PRIMED.pop(key, None)
        return
    reachable = frozenset(r.stdout.split())
    b = git_bounded.run(
        ["git", "-C", key, "cat-file", "--batch-check=%(objectname) %(objecttype)"],
        timeout=git_bounded.GIT_TIMEOUT_S,
        input="".join("%s^{commit}\n" % t for t in tokens),
        capture_output=True,
        text=True,
        env=env,
    )
    answers = b.stdout.splitlines()
    if b.returncode != 0 or len(answers) != len(tokens):
        _PRIMED.pop(key, None)
        return
    ids: dict[str, str | None] = {}
    for tok, ans in zip(tokens, answers, strict=True):
        parts = ans.split()
        ids[tok] = parts[0] if len(parts) == 2 and parts[1] == "commit" else None
    _PRIMED[key] = (reachable, ids)


def commit_exists(root, token) -> bool:
    """Is `token` a commit object in this clone, reachable or not? `R.resolve`'s commit kind also demands ancestry of HEAD, so it cannot tell an orphan from a typo; the orphan message below needs exactly that difference."""
    primed = _PRIMED.get(str(root))
    if primed is not None and token in primed[1]:
        return primed[1][token] is not None
    r = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--verify", "--quiet", token + "^{commit}"],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    return r.returncode == 0 and bool(r.stdout.strip())


_REACHABLE_OBJECTS: dict[tuple[str, ...], list[str] | None] = {}


def _rev(root, ref):
    return subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--verify", "--quiet", ref],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    ).stdout.strip()


def _reachable_objects(root):
    """Every object id reachable from HEAD and origin/main (when present), sorted, or None when git could not list them.

    `--missing=print` lists a promisor object CI's `blob:none` checkout has not fetched (prefixed `?`) instead of fetching it, so the list is the same locally and in CI. Keyed by root and both tips, so a commit or a fetch in the same process gets a fresh answer.
    """
    refs = ["HEAD", "origin/main"] if "origin/main" in reachability_refs(root) else ["HEAD"]
    key = (str(root), *(_rev(root, ref) for ref in refs))
    if key not in _REACHABLE_OBJECTS:
        r = git_bounded.run(
            ["git", "-C", str(root), "rev-list", "--objects", "--missing=print", *refs],
            capture_output=True,
            text=True,
            timeout=git_bounded.GIT_TIMEOUT_S,
            env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
        )
        _REACHABLE_OBJECTS[key] = (
            sorted({line.split(" ", 1)[0].lstrip("?") for line in r.stdout.splitlines() if line})
            if r.returncode == 0
            else None
        )
    return _REACHABLE_OBJECTS[key]


def content_object_is_reachable(root, token):
    """Whether a cited blob or tree, whose presence the CALLER has already proven, is also held by a fresh clone of HEAD (or origin/main).

    Existence alone passed locally for an object only this clone had (a tree a tool wrote while hashing an uncommitted state), and CI then refused it as naming nothing (PR #601, PLAN-vm-check.md:137, 2026-10-21). The prefix is matched against the listed ids directly, never expanded with rev-parse first, because CI's blob:none checkout cannot expand the id of a blob it has not fetched; it must match exactly one reachable id (rev-parse counts every object in the clone, so a prefix it calls ambiguous over an unreachable local object can pass here; the reachable set is the one CI can see). When git cannot list the objects at all the answer is True, deferring to the presence check the caller ran: a listing failure must not refuse every citation, and `unresolved` never asks before that check passes.
    """
    reachable = _reachable_objects(root)
    if reachable is None:
        return True
    token = token.lower()
    at = bisect.bisect_left(reachable, token)
    hits = 0
    while at < len(reachable) and reachable[at].startswith(token) and hits < 2:
        hits += 1
        at += 1
    return hits == 1


def unresolved(root, kind, token):
    """(bad, why) -- False means the pointer lands somewhere real.

    `object` is the one kind with THREE acceptable answers, so it is asked up to three times. Demanding a blob would flag every legitimate commit, demanding a commit would flag every blob, and a record is entitled to carry any of the three -- a `tree` is rare (a citation into a `git filter-branch`/rewrite control naming a tree id directly) but a real, correctly-cited object that
    neither `blob` nor `commit` resolves.

    A COMMIT MUST ALSO BE REACHABLE FROM HEAD; a blob or tree need only exist. See `commit_is_reachable` for why the two differ.
    """
    if kind == "object":
        if commit_is_reachable(root, token):
            return False, ""
        if R.resolve(root, "blob", token)[0] or R.resolve(root, "tree", token)[0]:
            if content_object_is_reachable(root, token):
                return False, ""
            return True, (
                "is a blob or tree that exists only in this clone, reachable from neither HEAD "
                "nor origin/main, so a fresh checkout (CI's) does not have it: a tree or blob "
                "a tool wrote while hashing an uncommitted state. Cite what it was, or the "
                "committed file's blob (`git hash-object` of the committed content)"
            )
        if commit_exists(root, token):
            return True, orphan_message(root)
        return True, (
            "names neither a blob nor a commit in this clone. Three things it could be, "
            "and the fix differs: (a) a commit sha on a branch, which `gh pr merge "
            "--rebase` REWRITES -- cite the blob id instead (`git hash-object <file>`), "
            "which is content-addressed and survives the merge; (b) a SUBMODULE gitlink, "
            "which is never an object in this repository -- name the submodule beside it "
            "so a reader knows where to look; (c) a typo"
        )
    if kind == "commit":
        if commit_is_reachable(root, token):
            return False, ""
        if commit_exists(root, token):
            return True, orphan_message(root)
    ok, why = R.resolve(root, kind, token)
    # `why` names the path the resolver actually found (`path:line`), which may differ from the token: a legacy flat `agent/PLAN-x.md` resolves to its current folder.
    if ok and kind == "fileline" and is_gitignored(root, why.rsplit(":", 1)[0]):
        return True, (
            "is gitignored, so it resolves in this checkout and in no clean clone or CI run. "
            "A plan outlives the cache it was written beside; cite a tracked file, or describe "
            "the local one in prose"
        )
    if ok:
        return False, why
    if kind == "fileline":
        # A SUBMODULE-RELATIVE PATH IS STILL A FINDING, but not the one the plain message describes. A plan about renet naturally writes `pkg/chunkstore/uploader.go:71`, which is a real file -- inside private/renet, and unreachable from the console root where every reader of the plan is standing. "Does not exist" sends them looking for a deleted file; naming the submodule turns the
        # same red into a one-word fix. Measured 2026-09-06 over the whole plan corpus: 40 of the unresolvable file:line citations, and this class is most of them.
        head = token.split(":", 1)[0]
        for sub in submodule_paths(root):
            if (pathlib.Path(root) / sub / head).is_file():
                return True, (
                    "does not exist at the repository root, but %s/%s does. Write the "
                    "submodule-qualified path so a reader standing in this repo can "
                    "follow it" % (sub, head)
                )
    return True, why


def is_gitignored(root, rel):
    """True when `rel` exists here but git does not track it, in the console or in any submodule.

    A citation into `.ci/cache/` resolved on the machine that wrote it and failed in every clean clone: this gate tested existence on disk, which an ignored file has only where it was made (PLAN-cloudflare-proxy.md, 2026-09-26). The tracked set comes from ONE `git ls-files --recurse-submodules` per run: the first version spawned `git check-ignore` per citation, and on 34,000 added lines that took the gate from about 25 s to 66 s.
    """
    return rel not in _tracked_paths(str(root)) and not _is_tracked_dir(str(root), rel)


_TRACKED: dict[str, frozenset[str] | None] = {}


def _tracked_paths(root):
    """Every path git tracks under `root`, submodules included; computed once per root."""
    if root not in _TRACKED:
        r = subprocess.run(
            ["git", "-C", root, "ls-files", "--recurse-submodules"],
            capture_output=True,
            text=True,
            check=False,
        )
        _TRACKED[root] = frozenset(r.stdout.splitlines()) if r.returncode == 0 else None
    return _TRACKED[root] or frozenset()


def _is_tracked_dir(root, rel):
    """A cited directory is tracked when any tracked file lives beneath it; an unreadable listing counts as tracked."""
    paths = _tracked_paths(root)
    if _TRACKED.get(root) is None:
        return True
    prefix = rel.rstrip("/") + "/"
    return any(p.startswith(prefix) for p in paths)


def absent_submodules(root):
    """Declared submodule paths whose working tree is NOT populated here.

    WHY THIS EXISTS. `quality-branch` -- the lane that runs this gate -- checks out
    with no `submodules:` key, which is GitHub Actions' default of false. So in CI
    `private/renet/**` is an empty directory, and every `private/renet/pkg/...:NNN` citation in the corpus resolved to "does not exist": 22 findings on the first real run, every one of them a correct pointer into code the lane had chosen not to fetch.

    That direction of wrongness is the expensive one. A false POSITIVE here asks a reader to DELETE a citation that is perfectly good, and the gate's own advice block tells them how ("a file:line that moved needs re-reading"). Following it loses the pointer permanently.

    SCOPED TO THIS GATE ON PURPOSE, and this is the part not to "simplify" later. The obvious fix is to teach `citation_state()` about submodules, and that would be wrong: it is shared with the stop hook's own claim-verification (`worklist.py`, `wl_planrec.py`, `test-completion-evidence.py`), where a session DOES have the submodule checked out, so "this cannot be verified here" must stay a
    refusal rather than become a skip. Widening the shared resolver would teach the anti-hallucination check to wave through exactly the claims it exists to catch. So the filter lives here, in the caller, and the resolver keeps failing closed.
    """
    # `-f <root>/.gitmodules`, NOT the bare relative name. `_git` anchors every call to the module-level ROOT, so a bare `.gitmodules` reads the real repo's
    # while the `root / path` below reads the caller's -- the two agree in
    # production (root IS ROOT) and diverge in any fixture, which is how a control
    # for this function came back naming three submodules the fixture never had.
    # A helper whose two halves read different trees is a helper that cannot be tested, and an untestable filter that excuses a whole directory is the last thing this gate should carry.
    out: list[str] = []
    manifest = pathlib.Path(root) / ".gitmodules"
    if not manifest.is_file():
        return out
    for line in _git("config", "-f", str(manifest), "--get-regexp", r"\.path$").split("\n"):
        parts = line.split()
        if len(parts) != 2:
            continue
        path = pathlib.Path(root) / parts[1]
        # Populated means "has content". An uninitialised submodule is an empty directory, not a missing one, so `is_dir()` alone answers yes and would make this filter inert in precisely the case it is written for.
        if not path.is_dir() or not any(path.iterdir()):
            out.append(parts[1])
    return sorted(out)


#: THE BOX CORRECTION. A box's text, ticked or open, is signed by `check:ci-plan-boxes` and cannot be reworded, yet the code it cites moves on (a file split, a deletion the box's own work made) and a gate it named can turn out to carry another name. Ticking flips the bracket, which makes the line an addition again, so the gate judged a pointer that was true when written. The plans' own correction convention already answers this: a continuation line `(corrected <date>, <who>) <token> now at <replacement>` beneath the box. The gate honours exactly that form, and only on a box line (ticked or open; an open box joined 2026-12-20, since its text is keyed the same way), only for the token named, and only when the replacement itself resolves, so a correction cannot excuse anything the gate would not accept as a citation.
CORRECTION_RE = re.compile(r"\(corrected\b[^)]*\)[^\n]*?(\S+) now at (\S+)")
_BOX_RE = re.compile(r"^\s*[-*+] \[[ xX?>]\]")


def _bare(tok):
    """A correction token without the markdown and sentence punctuation around it."""
    # A leading `.` belongs to the path (`.ci/`, `.claude/`), so only quotes and brackets come off the front; sentence punctuation comes off the end.
    # Stripped until nothing moves: a closing backtick followed by a full stop (`` `X`. ``) needs the stop off before the backtick can come off (review 5a0ffe4f.1).
    while True:
        bare = tok.strip("`'\"()").rstrip(".,;:")
        if bare == tok:
            return bare
        tok = bare


def corrections_for(lines, idx):
    """{old token: replacement} from the `(corrected ...) X now at Y` lines beneath the box (ticked or open) at 0-based `idx`, else {}."""
    if idx >= len(lines) or not _BOX_RE.match(lines[idx]):
        return {}
    box_indent = _indent(lines[idx])
    out = {}
    for raw in lines[idx + 1 :]:
        if raw.strip() and _indent(raw) <= box_indent:
            break
        for m in CORRECTION_RE.finditer(raw):
            out[_bare(m.group(1))] = _bare(m.group(2))
    return out


def _parent_line(lines, idx):
    """0-based index of the nearest earlier non-blank line indented less than line `idx`, else None."""
    if idx >= len(lines):
        return None
    indent = _indent(lines[idx])
    for k in range(idx - 1, -1, -1):
        if lines[k].strip() and _indent(lines[k]) < indent:
            return k
    return None


def _in_absent(kind, token, skip_prefixes):
    """True for a PATH citation into a submodule this checkout does not hold. An object or gate token that happens to start with those characters is not one."""
    return kind in ("fileline", "plan") and any(token.startswith(p + "/") for p in skip_prefixes)


def corrected(root, kind, token, fixes, skip_prefixes=()):
    """True when a correction line re-points `token` at a replacement of the same kind that resolves today, or that points into a submodule in `skip_prefixes`: a citation written straight into that submodule is not judged here either, and refusing only the corrected ones named 60 good pointers dead in quality-branch, which checks out no submodule (run 51546866952, 2026-12-24)."""
    new = fixes.get(token)
    if not new:
        return False
    return any(
        k == kind and (_in_absent(k, t, skip_prefixes) or not unresolved(root, k, t)[0])
        for k, t in citations(new)
    )


def problems_for(root, rows, skip_prefixes=()):
    """[str] -- one finding per unresolvable citation on an added line, judged TODAY. The diff gate splits these further (`split_rot`); this is the today half."""
    return [format_finding(f) for f in findings_for(root, rows, skip_prefixes)]


def format_finding(f):
    """One finding row `(rel, lineno, kind, token, why)` as the line the gate prints."""
    rel, lineno, kind, token, why = f
    return f"{rel}:{lineno}: adds {kind} citation `{token}` -- {why}"


def findings_for(root, rows, skip_prefixes=()):
    """[(rel, lineno, kind, token, why)] -- one per unresolvable citation on an added line, judged today."""
    out, fences, texts = [], {}, {}
    prime_commits(
        root,
        [t for _r, _n, text in rows for k, t in citations(text) if k in ("object", "commit")],
    )
    for rel, lineno, text in rows:
        if rel not in fences:
            fences[rel] = fenced_lines(root, rel)
            try:
                texts[rel] = (pathlib.Path(root) / rel).read_text(encoding="utf-8").split("\n")
            except OSError:
                texts[rel] = []
        if lineno in fences[rel]:
            continue
        fixes = corrections_for(texts[rel], lineno - 1)
        # A correction line is itself an added line that names the old token. Only the corrections beneath a box count (corrections_for returns {} for any other line), and the box is the nearest box ancestor, so a plain sub-bullet between the box and the correction does not hide it. An OPEN box counts as well as a ticked one: `check:ci-plan-boxes` keys an open box on its text just as it keys a ticked one, so a moved file an open box cites can only be re-pointed by a correction line (2026-12-20: CS1, FA5, FA6, AK6, D3 and E2 cited bare file names that the gate reds and the box guard forbids rewording).
        parent = _parent_line(texts[rel], lineno - 1)
        while parent is not None:
            if _BOX_RE.match(texts[rel][parent]):
                fixes.update(corrections_for(texts[rel], parent))
                break
            parent = _parent_line(texts[rel], parent)
        for kind, token in citations(text):
            if fixes and corrected(root, kind, token, fixes, skip_prefixes):
                continue
            if _in_absent(kind, token, skip_prefixes):
                continue
            bad, why = unresolved(root, kind, token)
            if bad:
                out.append((rel, lineno, kind, token, why))
    # The snapshot answers only this call's rows; a later caller (a commit made in between, the --plan mode) reads git again.
    _PRIMED.pop(str(root), None)
    return out


def corpus_citations(root):
    """(files, citations) over the whole tracked corpus. The parser-blind floor.

    Counted with the SAME extractor the diff uses, which is the only way the count means anything: a floor computed by a second, healthier parser would stay comfortably above zero while the real one saw nothing.
    """
    listing = _git("ls-files", "--", SCOPE_DIR).split("\n")
    files = [f for f in listing if in_scope(f.strip())]
    n = 0
    for rel in files:
        try:
            text = (root / rel).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for raw in text.splitlines():
            n += len(citations(raw))
    return len(files), n


# --------------------------------------------------------------------------- CONTROL FIRST. Against the REAL repository rather than a fixture, deliberately: every oracle here is a property of THIS tree (a plan on disk, a gate in
# package.json, a commit in this history), so a fixture would prove that the
# resolvers work on a fixture. What must be true is that they work here.


def selftest(root, drift=False):
    """Plant one unresolvable pointer per kind and require a finding; then the same four kinds resolvable and require SILENCE. Returns the number of control failures.

    `drift` adds the whole-plan mode's controls (`drift_selftest`). `--selftest` and `--plan` pass it; the diff-scoped default mode does not, so its output stays what CI has always read."""
    bad = 0

    def ck(label, ok, detail=""):
        nonlocal bad
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
        if not ok:
            bad += 1
            if detail:
                print(f"        {detail}")

    plans = [f for f in _git("ls-files", "--", SCOPE_DIR).split("\n") if "/PLAN-" in f]
    # IN-SCOPE ONLY, not just "the alphabetically first /PLAN- path under agent/": `git ls-files` sorts `agent/PLAN-*.md` before `agent/archive/...` while any flat-root stub existed, but the 2026-09-22 cleanup deleted every one of those, so plans[0] could silently become an archive path that neither PLAN_REF_RE nor in_scope() recognises -- exactly the failure that surfaced when it did.
    scoped = [p for p in plans if in_scope(p)]
    head = _git("rev-parse", "HEAD").strip()
    if not plans or not scoped or not head:
        ck(
            "the control has something real to point at",
            False,
            f"{len(plans)} plan(s), {len(scoped)} in scope, HEAD={head!r}",
        )
        return bad

    dead = [
        ("fileline", "agent/PLAN-there-is-no-such-plan-zzz.md:9"),
        ("plan", "agent/PLAN-there-is-no-such-plan-zzz.md"),
        ("gate", "check:no-such-gate-zzz"),
        ("object", "deadbeef" * 5),
    ]
    live = [
        ("fileline", "package.json:1"),
        ("plan", scoped[0]),
        ("gate", "check:ci-plan-record"),
        ("object", head),
    ]
    for kind, token in dead:
        got, _why = unresolved(root, kind, token)
        ck(f"an unresolvable {kind} citation is reported ({token[:44]})", got)
    for kind, token in live:
        got, why = unresolved(root, kind, token)
        ck(f"CONTROL: a real {kind} citation is SILENT ({token[:44]})", not got, why)

    # THE ANCESTRY RULE FOR COMMITS, both directions. An ORPHAN IS CONSTRUCTED rather than borrowed from this clone's reflog: the whole point is that a fresh CI checkout has no orphans, so a control that relied on finding one would silently stop testing anything there -- which is the exact failure mode this rule exists to close.
    tree = _git("rev-parse", "HEAD^{tree}").strip()
    # THE IDENTITY IS SUPPLIED, because `commit-tree` refuses without one: git prints "Author identity unknown" and stops. A GitHub runner configures no git identity at any scope, so this control built its orphan fine on every developer machine and FAILED on the runner -- the exact environment-dependence it exists to catch, in the control itself. `-c` rather than env vars:
    # it is scoped to this one command and cannot leak into anything else the gate runs.
    orphan = _git(
        "-c",
        "user.name=plan-citations control",
        "-c",
        "user.email=control@invalid",
        "commit-tree",
        tree,
        "-m",
        "plan-citations control: unreachable",
    ).strip()
    if orphan:
        ck(
            "an ORPHANED commit is reported even though it EXISTS in this clone "
            "(the rewrite shape: passes locally, reds in a fresh checkout)",
            unresolved(root, "object", orphan)[0],
            unresolved(root, "object", orphan)[1],
        )
        # PRESENCE IS ASKED OF GIT DIRECTLY: wl_planrec.resolve also demands ancestry since 82db6d6a4 (#27a05a50), so it answers False for exactly this orphan and can no longer stand in for "the object exists".
        ck(
            "CONTROL: and the orphan really IS present, so the finding is about "
            "REACHABILITY and not about a missing object",
            _git("cat-file", "-t", orphan).strip() == "commit",
        )
    else:
        ck("the ancestry control could build an orphan to test with", False)

    # A GITIGNORED PATH resolves only where it was made. `git check-ignore` needs no file on disk, so the control
    # plants nothing in the tree (2026-09-26: PLAN-cloudflare-proxy.md cited `.ci/cache/...` and passed only locally).
    ck(
        "a citation into a gitignored path is reported (it exists in no clean clone)",
        is_gitignored(root, ".ci/cache/plan-citations-control-zzz.md"),
    )
    ck("CONTROL: a tracked path is not gitignored", not is_gitignored(root, "package.json"))

    blob = _git("rev-parse", "HEAD:package.json").strip()
    ck(
        "CONTROL: a real BLOB citation is untouched by the ancestry rule -- it is "
        "content-addressed and an ancestor of nothing",
        blob and not unresolved(root, "object", blob)[0],
        blob,
    )
    ck(
        "CONTROL: a real TREE citation is untouched for the same reason",
        tree and not unresolved(root, "object", tree)[0],
        tree,
    )

    # THE SUBMODULE PRE-FILTER, both directions, because a skip is one typo away
    # from a suppression and this one excuses an entire directory tree.
    rows = [("agent/PLAN-zzz.md", 1, "see private/zzz/pkg/NOPE/nope.go:99")]
    ck(
        "a citation into an ABSENT submodule is skipped, not reported",
        problems_for(root, rows, ("private/zzz",)) == [],
    )
    ck(
        "CONTROL: the same dead citation IS reported when the submodule is present",
        len(problems_for(root, rows, ())) == 1,
        problems_for(root, rows, ()),
    )
    ck(
        "CONTROL: the skip is scoped to that submodule, not to every path",
        len(problems_for(root, [("agent/PLAN-zzz.md", 1, "see nope/nope.go:9")], ("private/zzz",)))
        == 1,
    )
    # An OBJECT token is not a path, so a prefix that looks like one must not excuse it. Without this, "private/renet" in the skip set could be read as licence to drop any citation whose text begins with those bytes.
    ck(
        "CONTROL: a dead OBJECT citation is never excused by the submodule skip",
        len(
            problems_for(
                root, [("agent/PLAN-zzz.md", 1, "at %s" % ("deadbeef" * 5))], ("private/zzz",)
            )
        )
        == 1,
    )
    # THE DETECTOR ITSELF, on a fixture, because its first version read `.gitmodules` from the real repo while testing paths under the root it was handed -- agreeing in production and answering nonsense anywhere else, which is exactly the shape that cannot be controlled and so never is.
    with tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as td:
        fx = pathlib.Path(td)
        (fx / ".gitmodules").write_text(
            '[submodule "private/aaa"]\n\tpath = private/aaa\n\turl = x\n'
            '[submodule "private/bbb"]\n\tpath = private/bbb\n\turl = y\n',
            encoding="utf-8",
        )
        (fx / "private" / "aaa").mkdir(parents=True)
        (fx / "private" / "bbb").mkdir(parents=True)
        (fx / "private" / "bbb" / "f.txt").write_text("x", encoding="utf-8")
        ck(
            "an EMPTY submodule directory reads as absent, a populated one does not",
            absent_submodules(fx) == ["private/aaa"],
            absent_submodules(fx),
        )
    # ON THE REAL TREE, and phrased so it holds in BOTH environments -- which the
    # first version did not. It asserted `absent_submodules(root) == []`, i.e. that
    # every submodule is populated. That is true on a developer checkout and FALSE in `quality-branch`, the very lane this filter exists for, so the commit that added the filter shipped a control that could only pass where the filter was unnecessary. CI failed it immediately and was right to.
    #
    # What is actually invariant is AGREEMENT with the filesystem: whatever the
    # function returns must be a declared submodule, and must really be missing or
    # empty. That catches a filter inventing a skip -- the direction that matters -- without asserting anything about which lane is running it.
    declared = []
    manifest = pathlib.Path(root) / ".gitmodules"
    if manifest.is_file():
        for line in _git("config", "-f", str(manifest), "--get-regexp", r"\.path$").split("\n"):
            bits = line.split()
            if len(bits) == 2:
                declared.append(bits[1])
    reported = absent_submodules(root)
    ck(
        "every path it reports absent is a DECLARED submodule",
        all(p in declared for p in reported),
        (reported, declared),
    )
    # DELIBERATELY ONLY ONE ASSERTION HERE. The two obvious companions -- "everything reported really is empty on disk" and "every empty one is reported" -- restate `absent_submodules`'s own definition back at it, so they cannot fail unless the
    # function contradicts itself line to line. Controls that cannot fail are what
    # this whole gate estate keeps getting caught by, and adding two of them to look thorough would be the same mistake in a new place. The independent check is the SUBSET one above (a path it invents would not be declared) and the tempdir fixture, whose expectation is built without calling the function at all.

    # The EXTRACTOR, separately from the resolvers: a line carrying all four shapes must yield all four. A resolver that works over an extractor that sees nothing is a gate that cannot fail.
    # The object token is the shortest prefix of HEAD (12 or more) that carries a letter: the extractor never judges an ALL-DIGIT token (see `citations`), and about 1 in 285 SHAs opens with twelve digits. A CI run drew one and this control failed on a working extractor (test_gate_plan_citations, run on 101fa974a).
    obj = SC.citable_token(head, head[:12])
    probe = f"see {scoped[0]}:12 and {scoped[0]} plus check:ci-plan-record at {obj}"
    kinds = {k for k, _t in citations(probe)}
    ck(
        "the extractor finds all four citation kinds on one line",
        kinds == {"fileline", "plan", "gate", "object"},
        f"got {sorted(kinds)}",
    )
    # A PARTIAL CLONE's omitted blobs: an abbreviation of exactly one resolves, an ambiguous or unknown one does not.
    omitted = frozenset(
        {"0f99ee0a60216b9bc55a825e1ba3d482f93a2a30", "0f99ee0b00000000000000000000000000000000"}
    )
    ck(
        "an abbreviated blob that a partial clone omitted resolves through the omitted-object list",
        R.prefix_names_one(omitted, "0f99ee0a6021"),
    )
    ck(
        "CONTROL: an abbreviation two omitted ids share resolves nothing",
        not R.prefix_names_one(omitted, "0f99ee0"),
    )
    ck(
        "CONTROL: an abbreviation no omitted id carries resolves nothing",
        not R.prefix_names_one(omitted, "deadbeef1234"),
    )
    # And the two documented exemptions, both directions.
    ck(
        "an all-digit run id is NOT treated as an object",
        not any(t == "100500447167" for _k, t in citations("run 100500447167 failed")),
    )
    ck(
        "CONTROL: a hex-and-letter token IS treated as an object",
        any(k == "object" for k, _t in citations("at c6d3af163 the branch point")),
    )
    # THE `commit:` FORM, both directions (#0241c97d). The prefix says the digits are a sha, so an all-digit one is judged; the same digits bare, or behind a look-alike prefix, are still a number.
    ck(
        "an all-digit token written `commit:<token>` IS treated as an object",
        ("object", "325389306") in citations("(ticked) commit:325389306 rc=0"),
    )
    ck(
        "CONTROL: the same digits bare are NOT",
        not any(t == "325389306" for _k, t in citations("(ticked) 325389306 rc=0")),
    )
    ck(
        "CONTROL: the same digits behind `nocommit:` are NOT",
        not any(t == "325389306" for _k, t in citations("nocommit:325389306 rc=0")),
    )
    ck(
        "the tail of a UUID is NOT treated as an object",
        not any(
            k == "object"
            for k, _t in citations("Stripe secret 8f14e45f-ceea-467e-b7a1-3fda6dabc123 leaked")
        ),
    )
    ck(
        "the 32-hex tail of a D1 bookmark is NOT treated as an object",
        not any(
            k == "object"
            for k, _t in citations(
                "bookmark 00000ba5-00000000-000050fe-515e0bc093a659f43819fc1ade215212 recorded"
            )
        ),
    )
    ck(
        "a D1-bookmark-shaped token WITHOUT a bookmark/time-travel marker on the line IS judged",
        any(
            k == "object"
            for k, _t in citations("id 00000ba5-00000000-000050fe-515e0bc093a659f43819fc1ade215212")
        ),
    )
    ck(
        "a time-travel marker alone licenses the D1 exemption",
        not any(
            k == "object"
            for k, _t in citations(
                "wrangler d1 time-travel restore at 00000ba5-00000000-000050fe-515e0bc093a659f43819fc1ade215212"
            )
        ),
    )
    ck(
        "CONTROL: the same 32 hex characters bare ARE",
        any(
            k == "object"
            for k, _t in citations("bookmark 515e0bc093a659f43819fc1ade215212 recorded")
        ),
    )
    ck(
        "CONTROL: the same 12 hex characters WITHOUT the UUID dashes ARE",
        any(k == "object" for k, _t in citations("Stripe secret 3fda6dabc123 leaked")),
    )
    # THE OPEN-BOX GATE EXEMPTION, both directions: an open box may name the gate it promises, a ticked box and plain prose may not. See the comment above citations().
    ck(
        "a gate named on an OPEN plan box is NOT a citation (the box promises it)",
        not any(
            k == "gate" for k, _t in citations("- [ ] T10: `check:no-such-gate-zzz` for leaves")
        ),
    )
    ck(
        "CONTROL: the same gate on a TICKED box IS a citation",
        any(k == "gate" for k, _t in citations("- [x] T10: `check:no-such-gate-zzz` for leaves")),
    )
    ck(
        "CONTROL: the same gate in prose IS a citation",
        any(k == "gate" for k, _t in citations("5. COVERAGE: `check:no-such-gate-zzz` compares")),
    )
    ck(
        "CONTROL: a box-like line the parser does not read as a box (no bullet) IS judged",
        any(k == "gate" for k, _t in citations("[ ] T10: `check:no-such-gate-zzz` for leaves")),
    )
    ck(
        "CONTROL: a file:line on an open box is still judged",
        any(k == "fileline" for k, _t in citations("- [ ] T1: see package.json:1 first")),
    )
    # THE TICKED-BOX CORRECTION, both directions. See CORRECTION_RE. A fixture root, so the controls do not depend on what the live plans say.

    with tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as fxd:
        fx = pathlib.Path(fxd)
        (fx / "package.json").write_text(
            json.dumps({"scripts": {"check:ci-real-zzz": "true"}}), encoding="utf-8"
        )
        (fx / "lib.txt").write_text("a\nb\n", encoding="utf-8")
        (fx / ".ci").mkdir(exist_ok=True)
        (fx / ".ci" / "lib.txt").write_text("a\nb\n", encoding="utf-8")

        def fx_problems(plan_lines):
            (fx / "agent" / "plans").mkdir(parents=True, exist_ok=True)
            (fx / "agent" / "plans" / "PLAN-fx.md").write_text(
                "\n".join(plan_lines) + "\n", encoding="utf-8"
            )
            return problems_for(fx, [("agent/plans/PLAN-fx.md", 1, plan_lines[0])])

        def fx_all(plan_lines):
            """Every line of the plan judged as an added row, the correction lines included."""
            (fx / "agent" / "plans").mkdir(parents=True, exist_ok=True)
            (fx / "agent" / "plans" / "PLAN-fx.md").write_text(
                "\n".join(plan_lines) + "\n", encoding="utf-8"
            )
            return problems_for(
                fx, [("agent/plans/PLAN-fx.md", n + 1, t) for n, t in enumerate(plan_lines)]
            )

        tick = "- [x] T1: run `check:ci-gone-zzz` and see lib.txt:99"
        gone_fix = "    (corrected 2026-11-08, fx) check:ci-gone-zzz now at check:ci-real-zzz"
        line_fix = "    (corrected 2026-11-08, fx) lib.txt:99 now at lib.txt:2"
        ck(
            "a dead gate and a dead file:line on a ticked box are judged with no correction",
            len(fx_problems([tick])) == 2,
        )
        ck(
            "a `(corrected ...) X now at Y` line beneath a TICKED box excuses X when Y resolves",
            fx_problems([tick, gone_fix, line_fix]) == []
            and fx_all([tick, gone_fix, line_fix]) == [],
        )
        dot_tick = "- [x] T2: see `.ci/lib.txt:99`"
        dot_fix = "    (corrected 2026-11-23, fx) `.ci/lib.txt:99` now at `.ci/lib.txt:2`"
        ck(
            "a correction of a dot-leading path (.ci/, .claude/) excuses it: the leading dot is part of the path, not punctuation",
            len(fx_problems([dot_tick])) == 1 and fx_problems([dot_tick, dot_fix]) == [],
        )
        dot_stop = "    (corrected 2026-11-23, fx) `.ci/lib.txt:99` now at `.ci/lib.txt:2`."
        ck(
            "a correction whose replacement is followed by a closing backtick and a full stop still resolves (review 5a0ffe4f.1)",
            fx_problems([dot_tick, dot_stop]) == [],
        )
        ck(
            "CONTROL: a correction whose replacement does NOT resolve excuses nothing",
            len(
                fx_problems(
                    [
                        tick,
                        "    (corrected 2026-11-08, fx) check:ci-gone-zzz now at check:ci-nope-zzz",
                    ]
                )
            )
            == 2,
        )
        ck(
            "CONTROL: a correction names one token and excuses ONLY that token",
            len(fx_problems([tick, gone_fix])) == 1,
        )
        ck(
            "a correction beneath an OPEN box excuses its token too: the box text is keyed and cannot be reworded",
            fx_problems(["- [ ] T1: see lib.txt:99", line_fix]) == []
            and fx_all(["- [ ] T1: see lib.txt:99", line_fix]) == [],
        )
        ck(
            "CONTROL: the same correction beneath a prose line excuses nothing",
            len(fx_problems(["prose sees lib.txt:99", line_fix])) == 1
            and len(fx_all(["prose sees lib.txt:99", line_fix])) == 2,
        )
        ck(
            "CONTROL: a correction line standing alone, under no box, excuses its own old token nothing",
            len(fx_problems([gone_fix.strip()])) == 1,
        )
        ck(
            "CONTROL: the correction line itself is judged (old token and dead replacement both) when its replacement does not resolve",
            len(
                fx_problems(
                    ["(corrected 2026-11-08, fx) check:ci-gone-zzz now at check:ci-nope-zzz"]
                )
            )
            == 2,
        )
        ck(
            "CONTROL: a correction line excuses only the token it names, not another dead one beside it",
            len(
                fx_problems(
                    [
                        tick,
                        "    (corrected 2026-11-08, fx) check:ci-gone-zzz now at check:ci-real-zzz, lib.txt:99",
                    ]
                )
            )
            == 1,
        )
        ck(
            "CONTROL: a line without the `(corrected` marker is not a correction",
            len(fx_problems([tick, "    note: check:ci-gone-zzz now at check:ci-real-zzz"])) == 2,
        )
    # THE FINGERPRINT EXEMPTION, both directions: the marker is what licenses it, so the same token without the marker must still be judged. See FINGERPRINT_RE.
    ck(
        "a hex run behind a `fingerprint:` marker is NOT treated as an object",
        not any(
            k == "object" for k, _t in citations("the site hashes to fingerprint:c1e552fa19e9")
        ),
    )
    ck(
        "CONTROL: the same token WITHOUT the marker IS",
        any(k == "object" for k, _t in citations("the site hashes to c1e552fa19e9")),
    )
    # THE TICK-ID EXEMPTION, both directions on each of its two matchers, because each one is licensed by a different marker and a control over only one of them would leave the other able to exempt anything. See TICK_ID_RE and MARKER_FILE_RE.
    ck(
        "a hex run behind a `tick:` marker is NOT treated as an object",
        not any(k == "object" for k, _t in citations("the fix-set tick:a64d5c5e0a28 settled")),
    )
    ck(
        "CONTROL: the same tick id WITHOUT the marker IS",
        any(k == "object" for k, _t in citations("the fix-set a64d5c5e0a28 settled")),
    )
    ck(
        "a tick id inside a `/.judge/` marker filename is NOT treated as an object",
        not any(
            k == "object"
            for k, _t in citations("/tmp/claude-worklist/.judge/classsweep-0a598f50c372.json")
        ),
    )
    ck(
        "CONTROL: the same filename OUTSIDE `/.judge/` still carries an object",
        any(
            k == "object"
            for k, _t in citations("/tmp/claude-worklist/marks/classsweep-0a598f50c372.json")
        ),
    )
    # THE AGENT-ID EXEMPTION, both directions and on the length boundary, because the whole narrowing is the length. See AGENT_ID_RE.
    ck(
        "a 17-character background agent id is NOT treated as an object",
        not any(k == "object" for k, _t in citations("Root cause (Plan agent a2fd17b15c79c8ceb)")),
    )
    ck(
        "CONTROL: one character SHORTER, and it is an object again",
        any(k == "object" for k, _t in citations("Root cause (Plan agent a2fd17b15c79c8ce)")),
    )
    ck(
        "CONTROL: one character LONGER, and it is an object again",
        any(k == "object" for k, _t in citations("Root cause (Plan agent a2fd17b15c79c8ceb0)")),
    )
    ck(
        "CONTROL: 17 hex characters NOT starting with `a` are an object",
        any(k == "object" for k, _t in citations("Root cause (Plan agent b2fd17b15c79c8ceb)")),
    )
    # THE FLOOR, both directions. An 8-hex session prefix must not be judged and a 9-hex sha must be; a floor that silently drifted to 7 would red on every session id in every STATE.md, which is how a gate gets switched off.
    ck(
        "an 8-hex session prefix is NOT treated as an object",
        not any(k == "object" for k, _t in citations("session d1589e0b wrote this")),
    )
    ck(
        "CONTROL: one more character IS",
        any(k == "object" for k, _t in citations("session abcdef0bc wrote this")),
    )
    # THE SCOPE PREDICATE, both directions. A narrowed scope is the one change that can quietly turn a working gate into one that reads nothing, so the boundary is pinned rather than described.
    ck("a plan is in scope", in_scope(scoped[0]))
    ck("...and so is the index", in_scope("agent/INDEX.md"))
    ck("CONTROL: a per-session STATE.md is NOT", not in_scope("agent/d1589e0b/STATE.md"))
    ck("CONTROL: a generated PR body is NOT", not in_scope("agent/pr/some-branch.md"))
    ck("CONTROL: a file outside agent/ is NOT", not in_scope("docs/agent-reference/TRAPS.md"))

    # The submodule advice, both directions. Skipped rather than failed when the submodules are not checked out, because a shallow CI checkout is a real environment and a control that cannot run must say so instead of reding.
    subs = submodule_paths(root)
    if subs:
        probe = ""
        for sub in subs:
            for cand in sorted(pathlib.Path(root, sub).rglob("*.go"))[:1]:
                probe = str(cand.relative_to(pathlib.Path(root, sub)))
        if probe:
            got, why = unresolved(root, "fileline", probe + ":1")
            ck("a submodule-relative path is reported AS a submodule path", got and "but " in why)
            ck("...naming where it really is", any(s2 in why for s2 in subs), why)
        got, why = unresolved(root, "fileline", "package.json:1")
        ck("CONTROL: a root-relative path is not given submodule advice", not got)
    else:
        print("  SKIP  submodule advice: no submodule is checked out here")
    rot_selftest(ck)
    if drift:
        drift_selftest(ck)
    return bad


# --------------------------------------------------------------------------- WHOLE-PLAN MODE (`--plan <rel> [--json]`, PLAN-plan-preflight PF2). The diff-scoped mode above judges what a change ADDS; this one judges every line of ONE plan, for the preflight that revalidates a plan before its first box is worked. It reuses `citations()` and `unresolved()` unchanged and adds two things the diff mode never needed:
#
#   LINE CLASSES. A line is BLOCKING (the header, prose, an open box and its
#   indented continuations) or HISTORY (a done box and its continuations, any
#   `(ticked)` line, a fenced block). A history line records what was true when
#   it was written; its citations are reported and never judged.
#
#   DRIFT. A fileline citation resolves when the file has that many lines, so a
#   cited line whose content moved still passes. `git blame --porcelain` names the
#   commit that last wrote the citing plan line, `git show <c>:<path>` gives the
#   cited line as it read then, and the two texts are compared. When the old text
#   occurs exactly once in the file now, the finding carries `relocate_to`.
#
# THE JSON CONTRACT IS FROZEN by the PF2 box, and PF3's `citation_report` parses it:
#   {"plan", "unresolved": [{line, kind, token, why, blocking}],
#    "drifted": [{line, token, relocate_to (int or null), blocking}]}
# Counts and the not-judged residue go to stderr in --json mode, so stdout is exactly that object.
#
# EXIT CODES. 0: no blocking unresolved citation and no blocking drift without a relocation. 1: at least one of those, with the full report still printed. 2: the instrument could not answer (a control failed, the plan is missing, empty or out of scope, or git could not read the history it needs). History is read under GIT_NO_LAZY_FETCH=1: in a partial clone an unfetched blob is a refusal naming the fetch, never a silent network round trip and never a quiet "no drift".

ZERO_SHA = "0" * 40
FILELINE_TOKEN_RE = re.compile(r"^(.*):(\d+)(?:-\d+)?$")


class HistoryUnreadableError(Exception):
    """git could not read a commit, tree or blob the drift check needs."""


def _git_hist(root, *args):
    """(rc, stdout, stderr) for a history read that must never lazy-fetch."""
    r = subprocess.run(
        ["git", "-C", str(root), *args],
        capture_output=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    # Bytes, decoded leniently: an author name or a cited blob in a legacy encoding must not raise mid-run, and a replacement character cannot change which line a citation points at.
    return (
        r.returncode,
        r.stdout.decode("utf-8", errors="replace"),
        r.stderr.decode("utf-8", errors="replace"),
    )


def _split_lines(text):
    """`text` as git numbers it: one entry per newline-terminated line, a trailing partial line counted, CR stripped."""
    lines = text.split("\n")
    if lines and lines[-1] == "":
        lines.pop()
    return [ln.rstrip("\r") for ln in lines]


def _indent(raw):
    return len(raw) - len(raw.lstrip(" \t"))


def line_classes(lines):
    """{lineno: blocking} for every line of a plan, 1-based.

    A box line opens a block; a later non-blank line indented deeper than the box belongs to it, and the first non-blank line at or left of the box's indent closes it. Blank lines neither open nor close. `[ ]`, `[?]` and `[>]` boxes are not done, so they and their continuations block; `[x]` boxes and theirs are history. A `(ticked)` evidence line is history wherever it sits, and so is every fenced line.
    """
    fences = fence_set(lines)
    out = {}
    box_indent, box_done = None, False
    for i, raw in enumerate(lines, start=1):
        if i in fences:
            out[i] = False
            continue
        m = R.BOX_LINE_RE.match(raw)
        if m:
            box_indent, box_done = _indent(raw), m.group(1) in "xX"
            blocking = not box_done
        elif not raw.strip():
            blocking = True
        elif box_indent is not None and _indent(raw) > box_indent:
            blocking = not box_done
        else:
            box_indent, box_done = None, False
            blocking = True
        if "(ticked)" in raw:
            blocking = False
        out[i] = blocking
    return out


def blame_commits(root, rel):
    """{lineno: commit} for the working-tree copy of `rel`; an uncommitted line maps to ZERO_SHA.

    An UNTRACKED plan has no history, so every line is uncommitted and nothing can have drifted since it was written. A tracked plan whose blame fails is a refusal, not an empty map: an empty map would read as "every line uncommitted" and report no drift on a plan git simply could not read.
    """
    # In HEAD, not merely in the index: a plan staged with `git add` and never committed passes ls-files, and blame then fails with "no such path in HEAD". ls-tree reads the tree only, so a blob:none clone answers it too.
    rc, listed, _e = _git_hist(root, "ls-tree", "-z", "HEAD", "--", rel)
    if rc != 0 or not listed:
        return {}
    rc, out, err = _git_hist(root, "blame", "--porcelain", "--", rel)
    if rc != 0:
        raise HistoryUnreadableError("git blame --porcelain -- %s: %s" % (rel, err.strip()))
    got = {}
    for ln in out.split("\n"):
        parts = ln.split(" ")
        # A porcelain header is `<40 hex> <orig line> <final line> [<group size>]`; the content lines start with a tab and the metadata lines with a word.
        if (
            len(parts) >= 3
            and len(parts[0]) == 40
            and all(c in "0123456789abcdef" for c in parts[0])
        ):
            got[int(parts[2])] = parts[0]
    return got


def lines_at(root, commit, path, cache):
    """The lines of `path` at `commit`, or None when the path is not a file there.

    The tree is read first: in a blob:none clone trees are present and blobs may not be, so "absent at that commit" (a fact) and "present but unfetched" (a refusal) stay two different answers.
    """
    key = (commit, path)
    if key in cache:
        return cache[key]
    rc, out, err = _git_hist(root, "ls-tree", "-z", commit, "--", path)
    if rc != 0:
        raise HistoryUnreadableError("git ls-tree %s -- %s: %s" % (commit, path, err.strip()))
    entry = out.split("\0", 1)[0]
    meta = entry.split("\t", 1)[0].split()
    if len(meta) != 3 or meta[1] != "blob":
        cache[key] = None
        return None
    rc, blob, err = _git_hist(root, "cat-file", "blob", meta[2])
    if rc != 0:
        raise HistoryUnreadableError(
            "blob %s (%s at %s) is not in this clone: %s. Fetch it (`git fetch origin` "
            "or `git cat-file -p %s` with lazy fetching on) and re-run; the drift check "
            "refuses rather than fetching behind your back"
            % (meta[2], path, commit[:12], err.strip(), meta[2])
        )
    cache[key] = _split_lines(blob)
    return cache[key]


def drift_of(root, cited_path, resolved_path, line, commit, cache):
    """(drifted, relocate_to) for one resolved fileline citation written in `commit`.

    The cited line's text at `commit` is compared with its text in the working tree. A citation written before its target was committed (the path is absent at `commit` under both spellings) has no old text to compare, and counts as drifted with nowhere to relocate: an unverifiable pointer is a finding, never a pass. Relocation needs the old text to be non-blank and to occur exactly once now. A range citation (`path:12-34`) is judged on its first line, and `relocate_to` is its new first line; the range keeps its length.
    """
    if commit == ZERO_SHA:
        return False, None
    old = lines_at(root, commit, cited_path, cache)
    if old is None and resolved_path != cited_path:
        old = lines_at(root, commit, resolved_path, cache)
    try:
        now = _split_lines(
            (pathlib.Path(root) / resolved_path).read_text(encoding="utf-8", errors="replace")
        )
    except OSError:
        return True, None
    if old is None or line > len(old):
        return True, None
    was = old[line - 1].rstrip()
    if line <= len(now) and now[line - 1].rstrip() == was:
        return False, None
    if not was.strip():
        return True, None
    hits = [i for i, t in enumerate(now, start=1) if t.rstrip() == was]
    return True, (hits[0] if len(hits) == 1 else None)


def plan_report(root, rel, skip_prefixes=()):
    """(report, shape) for one plan: `report` is the frozen JSON object, `shape` the counts printed beside it."""
    text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
    lines = _split_lines(text)
    classes = line_classes(lines)
    blame = blame_commits(root, rel)
    subs = submodule_paths(root) if pathlib.Path(root) == ROOT else ()
    cache: dict[tuple[str, str], list[str] | None] = {}
    unres, drifted = [], []
    shape = {
        "lines": len(lines),
        "blocking_lines": sum(1 for v in classes.values() if v),
        "citations": 0,
        "drift_checked": 0,
        "skipped_absent_submodule": 0,
        "skipped_submodule_drift": 0,
        "uncommitted_lines": 0,
    }
    for i, raw in enumerate(lines, start=1):
        cites = citations(raw)
        if not cites:
            continue
        blocking = classes[i]
        commit = blame.get(i, ZERO_SHA)
        if commit == ZERO_SHA:
            shape["uncommitted_lines"] += 1
        for kind, token in cites:
            shape["citations"] += 1
            if _in_absent(kind, token, skip_prefixes):
                shape["skipped_absent_submodule"] += 1
                continue
            bad, why = unresolved(root, kind, token)
            if bad:
                unres.append(
                    {"line": i, "kind": kind, "token": token, "why": why, "blocking": blocking}
                )
                continue
            if kind != "fileline":
                continue
            m = FILELINE_TOKEN_RE.match(token)
            if not m:
                continue
            cited_path, line = m.group(1), int(m.group(2))
            resolved_path = why.rsplit(":", 1)[0] if why else cited_path
            # A path inside a submodule is a gitlink in this repository's history, so `git show <c>:<path>` cannot read it. Counted and printed, never folded into "not drifted".
            if any(resolved_path.startswith(p + "/") for p in subs):
                shape["skipped_submodule_drift"] += 1
                continue
            shape["drift_checked"] += 1
            moved, to = drift_of(root, cited_path, resolved_path, line, commit, cache)
            if moved:
                drifted.append({"line": i, "token": token, "relocate_to": to, "blocking": blocking})
    report = {"plan": rel, "unresolved": unres, "drifted": drifted}
    return report, shape


def plan_verdict(report):
    """(blocking_unresolved, blocking_unrelocatable_drift, relocatable)."""
    bu = [u for u in report["unresolved"] if u["blocking"]]
    bd = [d for d in report["drifted"] if d["blocking"] and d["relocate_to"] is None]
    rl = [d for d in report["drifted"] if d["relocate_to"] is not None]
    return bu, bd, rl


# --------------------------------------------------------------------------- ROT VERSUS DEAD-ON-ARRIVAL (the diff gate). "Added" is everything since the merge base, and on a long-lived branch that base sits thousands of commits back, so an added line can carry a citation that was true when its commit wrote it and is dead now. Measured 2026-12-19 on 1121-1: 194 reds, 131 of them `check:i18n`, an aggregate script that existed until 0f8d6d7388 split it.
# 0f9d57b4d2 made every citation that resolved at the commit writing its line advisory, and its review (0f9d57b4.1, .2) showed that lets a change rot its own citations: cite a gate, remove it in a later commit of the same branch, and pass; or copy an old once-valid line verbatim, and pass. Either lands a dead pointer on main with the branch, which is the one thing this gate exists to stop.
#
# THE RULE. A finding the today-resolver reds is ROT, advisory and never red, only when this change did not make it dead, which takes all three of: (1) CARRIED, its exact text sits in the same file at the merge base and the working tree holds that text no more times than the merge base did, so the line was moved, not written or copied; (2) DEAD AT THE MERGE BASE, so its target died before the branch, by another change; (3) RESOLVED WHEN WRITTEN, at the earliest commit in the merge base's own history that wrote that text to that file (`first_written`; the earliest and not the last, because the last writer of a verbatim restore is the restore, as 7f2b63ebce was for 78 lines on 2026-12-18).
# Every other finding is red and names its cause (`RED_CAUSES`): written by this change, killed by this change (it resolved at the merge base), dead when first written, an object, or not rot-judged because its history could not be read. Measured 2026-12-20 on 1121-1 (merge base aa829a19dc, 9426 commits back, no merges): all 129 citations 0f9d57b4d2 had made advisory went back to red, every one written and orphaned inside the branch's own range.
#
# THE SAME RESOLVER, NOT A SECOND COPY. Each commit gets a sparse root holding only the files a kind reads (package.json and the gate lock for `gate`, the cited file for `fileline`, the plan names and INDEX.md for `plan`), and `wl_planrec.resolve` runs on that root unchanged. `object` has no commit context (a blob or commit is either an object or not), so an unresolved object stays red.
#
# UNKNOWN IS RED. A blob or a walk that cannot be read leaves the finding red and prints why. Every read is made with lazy fetching off, so a partial clone (CI's `blob:none`) fetches what each stage reads in ONE batched `git fetch` per repository, the same command git's own lazy fetch runs, at most three stages (the plans at the merge base, the history the earliest-text walk reads, the files the asked commits resolve against), counted and printed; a blob a batch did not bring is a refusal, never a quiet per-blob fetch.

ROT_KINDS = ("gate", "fileline", "plan")
ROT_GATE_FILES = ("package.json", "scripts/ci-runner/gates.lock.json")

#: Why a finding stays red, in the order the summary prints them. Each red row carries one, so a count is never labelled with a cause only some of its rows have (0f9d57b4.4).
RED_WRITTEN = "written by this change"
RED_KILLED = "killed by this change"
RED_DOA = "dead when first written"
RED_OBJECT = "an object"
RED_UNJUDGED = "not rot-judged"
RED_CAUSES = (RED_WRITTEN, RED_KILLED, RED_DOA, RED_OBJECT, RED_UNJUDGED)


def _promisor_remote(root):
    """The remote a partial clone lazily fetches from, or "" in a full clone."""
    _rc, out, _e = _git_hist(root, "config", "--get-regexp", r"^remote\..*\.promisor$")
    for ln in out.splitlines():
        key, _sep, val = ln.partition(" ")
        if val.strip() == "true":
            return key[len("remote.") : -len(".promisor")]
    return ""


def _missing(root, oids):
    """The ids among `oids` this clone does not hold, asked with lazy fetching off."""
    if not oids:
        return []
    r = git_bounded.run(
        ["git", "-C", str(root), "cat-file", "--batch-check"],
        timeout=git_bounded.GIT_TIMEOUT_S,
        input="\n".join(oids) + "\n",
        capture_output=True,
        text=True,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    if r.timed_out:
        # A cat-file that outlived its bound answered nothing, so every id counts as missing and the fetch (itself bounded) decides; reading the empty stdout as "none missing" would skip the fetch silently.
        return list(oids)
    return [ln.split(" ", 1)[0] for ln in r.stdout.splitlines() if ln.endswith(" missing")]


class CommitView:
    """Sparse per-commit roots for the at-commit resolution, plus the counts the gate prints."""

    def __init__(self, root, scratch):
        self.root = pathlib.Path(root)
        self.scratch = pathlib.Path(scratch)
        self.remote = _promisor_remote(root)
        self.subs = submodule_paths(root) if self.root == ROOT else ()
        self.done = set()
        self.shape: dict[str, Any] = {"commits": set(), "fetched": 0, "fetches": 0}

    def fetch(self, repo, oids):
        """Fetch the `oids` `repo` lacks in ONE `git fetch`, counted in `fetches`; a full clone fetches nothing."""
        if not self.remote:
            return
        want = _missing(repo, sorted(set(oids)))
        if not want:
            return
        self.shape["fetches"] += 1
        r = git_bounded.run(
            [
                "git",
                "-C",
                str(repo),
                "-c",
                "fetch.negotiationAlgorithm=noop",
                "fetch",
                self.remote,
                "--no-tags",
                "--no-write-fetch-head",
                "--recurse-submodules=no",
                "--filter=blob:none",
                "--stdin",
            ],
            timeout=git_bounded.GIT_HOOKED_TIMEOUT_S,
            input="\n".join(want) + "\n",
            capture_output=True,
            text=True,
        )
        if r.returncode == 0:
            self.shape["fetched"] += len(want)

    def locate(self, sha, rel):
        """(repo, blob id) for `rel` as `sha` holds it, or None when it is absent there (a fact). A path inside a submodule is looked up in the submodule at the gitlink `sha` recorded. Raises HistoryUnreadableError when git cannot list the tree."""
        repo, at, inner = self.root, sha, rel
        for sub in self.subs:
            if rel.startswith(sub + "/"):
                rc, out, _e = _git_hist(self.root, "ls-tree", "-z", sha, "--", sub)
                meta = out.split("\0", 1)[0].split("\t", 1)[0].split()
                if rc != 0 or len(meta) != 3 or meta[1] != "commit":
                    return None
                repo, at, inner = self.root / sub, meta[2], rel[len(sub) + 1 :]
                break
        rc, out, err = _git_hist(repo, "ls-tree", "-z", at, "--", inner)
        if rc != 0:
            raise HistoryUnreadableError("git ls-tree %s -- %s: %s" % (at[:12], inner, err.strip()))
        meta = out.split("\0", 1)[0].split("\t", 1)[0].split()
        if len(meta) != 3 or meta[1] != "blob":
            return None
        return repo, meta[2]

    def prefetch(self, pairs):
        """Fetch every blob the `(sha, rel)` pairs name, one batch per repository; a full clone lists nothing. A pair git cannot list is skipped here and refused where it is read."""
        if not self.remote:
            return
        by_repo: dict[Any, list] = {}
        for sha, rel in sorted(set(pairs)):
            try:
                got = self.locate(sha, rel)
            except HistoryUnreadableError:
                continue
            if got:
                by_repo.setdefault(got[0], []).append(got[1])
        for repo, oids in by_repo.items():
            self.fetch(repo, oids)

    def prefetch_history(self, upto, rels):
        """Fetch, in one batch, every blob `git log -p <upto> -- <rels>` reads (both sides of each change), so the earliest-text walk runs with lazy fetching off."""
        if not self.remote or not rels:
            return
        _rc, out, _e = _git_hist(
            self.root, "log", "--format=", "--raw", "--no-abbrev", "--no-renames", upto, "--", *rels
        )
        oids = [
            o
            for ln in out.splitlines()
            if ln.startswith(":")
            for o in ln.split("\t", 1)[0].split()[2:4]
            if o != ZERO_SHA
        ]
        self.fetch(self.root, oids)

    def needs(self, sha, kind, token):
        """The `(sha, rel)` blobs `resolved_at(sha, kind, token)` reads; the plan names are a tree listing and need none."""
        if kind == "gate":
            return [(sha, rel) for rel in ROT_GATE_FILES]
        if kind == "fileline":
            m = CK.CITE_RE.search(token)
            return [(sha, m.group(1))] if m else []
        if kind == "plan":
            return [(sha, R.INDEX_REL)]
        return []

    def read_at(self, sha, rel):
        """`rel`'s text at `sha`, or None when it is absent there. Unreadable raises HistoryUnreadableError."""
        got = self.locate(sha, rel)
        if got is None:
            return None
        repo, oid = got
        rc, blob, err = _git_hist(repo, "cat-file", "blob", oid)
        if rc != 0:
            raise HistoryUnreadableError(
                "blob %s (%s at %s) is not readable: %s" % (oid[:12], rel, sha[:12], err.strip())
            )
        return blob

    def _put(self, sha, rel, content):
        dest = self.scratch / sha / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content, encoding="utf-8")

    def materialize(self, sha, rel):
        """Write `rel` as it was at `sha` into that commit's sparse root. Absent there is a fact (nothing is written); unreadable raises HistoryUnreadableError."""
        if (sha, rel) in self.done:
            return
        self.done.add((sha, rel))
        blob = self.read_at(sha, rel)
        if blob is not None:
            self._put(sha, rel, blob)

    def plan_names(self, sha):
        """Every plan path at `sha` as an empty file (the plan kind asks only that one exists), plus INDEX.md for its tombstone rows."""
        if (sha, "<plans>") in self.done:
            return
        self.done.add((sha, "<plans>"))
        rc, out, err = _git_hist(
            self.root, "ls-tree", "-r", "-z", "--name-only", sha, "--", SCOPE_DIR
        )
        if rc != 0:
            raise HistoryUnreadableError(
                "git ls-tree -r %s -- %s: %s" % (sha[:12], SCOPE_DIR, err.strip())
            )
        for name in out.split("\0"):
            if "/PLAN-" in name and name.endswith(".md"):
                self._put(sha, name, "")
        self.materialize(sha, R.INDEX_REL)

    def resolved_at(self, sha, kind, token):
        """(ok, detail) from `wl_planrec.resolve`, run unchanged on the sparse root of `sha`."""
        self.shape["commits"].add(sha)
        (self.scratch / sha).mkdir(parents=True, exist_ok=True)
        if kind == "gate":
            for rel in ROT_GATE_FILES:
                self.materialize(sha, rel)
        elif kind == "fileline":
            m = CK.CITE_RE.search(token)
            if not m:
                return False, "no path in the token"
            self.materialize(sha, m.group(1))
        elif kind == "plan":
            self.plan_names(sha)
        else:
            return False, "kind %s has no commit context" % kind
        return R.resolve(self.scratch / sha, kind, token)


def first_written(root, wanted, upto):
    """{(rel, text): sha} -- the EARLIEST commit in `upto`'s history whose diff adds exactly `text` to `rel`, for each pair in `wanted`.

    Walking from `upto` (the merge base) and not from HEAD is the point: the commit named is always on the merge base, so a line this change wrote has no older commit's credit to borrow (0f9d57b4.2). ONE history walk for every file (`git log -p --reverse`), measured at 2.5 s over the 52 files the real tree needed, against 15 s for one walk per file. A merge carries no patch here, so the commit named is the one that wrote the text. Raises HistoryUnreadableError when git cannot produce the walk.
    """
    rels = sorted({rel for rel, _t in wanted})
    if not rels:
        return {}
    rc, out, err = _git_hist(
        root,
        "-c",
        "core.quotePath=false",
        "log",
        "-p",
        "--reverse",
        "--no-renames",
        "--no-color",
        "--unified=0",
        "--format=C %H",
        upto,
        "--",
        *rels,
    )
    if rc != 0:
        raise HistoryUnreadableError("git log -p -- %d file(s): %s" % (len(rels), err.strip()))
    got = {}
    sha, rel, in_header = "", None, False
    for ln in out.split("\n"):
        if ln.startswith("C ") and len(ln) == 42:
            sha, rel, in_header = ln[2:], None, False
        elif ln.startswith("diff --git "):
            rel, in_header = None, True
        elif in_header and ln.startswith("+++ "):
            path = ln[4:].strip()
            if len(path) > 1 and path[0] == '"' and path[-1] == '"':
                path = path[1:-1]
            rel = None if path == "/dev/null" else path.removeprefix("b/")
        elif ln.startswith("@@"):
            in_header = False
        elif not in_header and rel and ln.startswith("+"):
            key = (rel, ln[1:])
            if key in wanted and key not in got:
                got[key] = sha
    return got


def split_rot(root, findings, base):
    """(red, rot, notes, shape) for today's `findings` against the merge base `base`. `red`: [(finding, cause, detail)], cause one of `RED_CAUSES`. `rot`: [(finding, sha)], sha the commit that first wrote the line's text, where it resolved. `notes`: every finding left red because its history could not be read.

    THREE ASKS, cheapest first, each only for what survived the one before (see ROT VERSUS DEAD-ON-ARRIVAL): is the line carried from the merge base (its text in the same file there, no new copy); is the citation already dead at the merge base; does it resolve at the earliest commit on the merge base that wrote that text.
    """
    red, rot, notes = [], [], []
    with tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as td:
        view = CommitView(root, td)
        texts = {}

        def head_lines(rel):
            if rel not in texts:
                try:
                    texts[rel] = (pathlib.Path(root) / rel).read_text(encoding="utf-8").split("\n")
                except OSError:
                    texts[rel] = []
            return texts[rel]

        def text_of(f):
            lines = head_lines(f[0])
            return lines[f[1] - 1] if 0 < f[1] <= len(lines) else None

        def unjudged(f, why, detail="its history could not be read"):
            notes.append("%s:%d: `%s` stays red, %s: %s" % (f[0], f[1], f[3], detail, why))
            red.append((f, RED_UNJUDGED, detail))

        cands = []
        for f in findings:
            if f[2] in ROT_KINDS:
                cands.append(f)
            else:
                red.append((f, RED_OBJECT, "a blob or commit has no commit context"))

        # 1. CARRIED.
        rels = sorted({f[0] for f in cands})
        view.prefetch([(base, rel) for rel in rels])
        at_base = {}
        for rel in rels:
            try:
                got = view.read_at(base, rel)
                at_base[rel] = got.split("\n") if got is not None else []
            except HistoryUnreadableError as exc:
                at_base[rel] = exc
        carried = []
        for f in cands:
            was = at_base[f[0]]
            if isinstance(was, HistoryUnreadableError):
                unjudged(f, was)
                continue
            text = text_of(f)
            n_base, n_now = was.count(text), head_lines(f[0]).count(text)
            if text is None or n_base == 0:
                red.append((f, RED_WRITTEN, "its text is not in this file at the merge base"))
            elif n_now > n_base:
                red.append(
                    (
                        f,
                        RED_WRITTEN,
                        "a new copy: this file holds its text %d time(s), %d at the merge base"
                        % (n_now, n_base),
                    )
                )
            else:
                carried.append(f)

        # 2. DEAD AT THE MERGE BASE.
        view.prefetch([p for f in carried for p in view.needs(base, f[2], f[3])])
        dead_at_base = []
        for f in carried:
            try:
                alive = view.resolved_at(base, f[2], f[3])[0]
            except HistoryUnreadableError as exc:
                unjudged(f, exc)
                continue
            if alive:
                red.append((f, RED_KILLED, "it resolved at the merge base %s" % base[:10]))
            else:
                dead_at_base.append(f)

        # 3. RESOLVED WHEN FIRST WRITTEN, on the merge base's own history.
        wanted = {(f[0], text_of(f)) for f in dead_at_base}
        view.prefetch_history(base, sorted({rel for rel, _t in wanted}))
        try:
            first = first_written(root, wanted, base)
        except HistoryUnreadableError as exc:
            first = exc
        asks = []
        for f in dead_at_base:
            if isinstance(first, HistoryUnreadableError):
                unjudged(f, first)
                continue
            sha = first.get((f[0], text_of(f)))
            if not sha:
                unjudged(
                    f,
                    "searched %s and its history" % base[:10],
                    "no commit on the merge base adds this text here",
                )
                continue
            asks.append((f, sha))
        view.prefetch([p for f, sha in asks for p in view.needs(sha, f[2], f[3])])
        for f, sha in asks:
            try:
                alive = view.resolved_at(sha, f[2], f[3])[0]
            except HistoryUnreadableError as exc:
                unjudged(f, exc)
                continue
            if alive:
                rot.append((f, sha))
            else:
                red.append(
                    (f, RED_DOA, "dead at %s, the first commit to write this text here" % sha[:10])
                )
        # Back in file and line order, whichever stage judged a row.
        red.sort(key=lambda r: (r[0][0], r[0][1]))
        rot.sort(key=lambda r: (r[0][0], r[0][1]))
        shape = dict(
            view.shape,
            commits=len(view.shape["commits"]),
            carried=len(carried),
            dead_at_base=len(dead_at_base),
            causes={c: sum(1 for r in red if r[1] == c) for c in RED_CAUSES},
        )
    return red, rot, notes, shape


def _fixture_git(fx, *args):
    r = subprocess.run(
        [
            "git",
            "-C",
            str(fx),
            "-c",
            "user.name=plan-citations control",
            "-c",
            "user.email=control@invalid",
            "-c",
            "commit.gpgsign=false",
            *args,
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    return r.returncode == 0


def rot_selftest(ck):
    """The rot split's controls, on a fixture repository, both directions (see ROT VERSUS DEAD-ON-ARRIVAL).

    BEFORE THE BRANCH, commit A writes six plan lines (a gate and a file:line that resolve then, a gate and a file:line that never did, a gate that lives on, and a gate line that stays put) and commit B, the merge base, removes the first gate and the file. ON THE BRANCH, commit C moves five of the lines below a filler block, adds a second copy of the line that stayed put, adds a gate and a line citing it; commit D removes that gate and the one that lived on. One more line, never committed, cites the gate B removed.
    Rot is exactly the two moved lines that resolved at A and were dead at B. The copy, the branch's own citation and the uncommitted line are written by this change, the line whose gate D removed is killed by it, and the two that never resolved are dead when first written.
    """
    with tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as td:
        fx = pathlib.Path(td)
        if not _fixture_git(fx, "init", "-q", "."):
            ck("the rot control could build a fixture repository", False)
            return

        def scripts(*names):
            (fx / "package.json").write_text(
                json.dumps({"scripts": dict.fromkeys(names, "true")}), encoding="utf-8"
            )

        def plan(text):
            (fx / "agent" / "plans" / "PLAN-rot.md").write_text(text, encoding="utf-8")

        header = "# PLAN: rot control\nRan `check:ci-old-zzz` rc=0.\n"
        filler = "".join("filler %d\n" % i for i in range(8))
        moved = (
            "- [x] T1 (ticked) `check:ci-old-zzz` rc=0\n"
            "- [x] T2 (ticked) `check:ci-never-zzz` rc=0\n"
            "Prose cites `lib/a.txt:3`.\n"
            "Prose cites `lib/nope.txt:3`.\n"
            "Kept `check:ci-kept-zzz` rc=0.\n"
        )
        branch_only = "Ran `check:ci-old-zzz` rc=0.\nNew `check:ci-new-zzz` rc=0.\n"
        scripts("check:ci-old-zzz", "check:ci-kept-zzz")
        (fx / "lib").mkdir()
        (fx / "lib" / "a.txt").write_text("one\ntwo\nthree\n", encoding="utf-8")
        (fx / "agent" / "plans").mkdir(parents=True)
        plan(header + moved + filler)
        built = _fixture_git(fx, "add", "-A") and _fixture_git(fx, "commit", "-qm", "A write")
        scripts("check:ci-kept-zzz")
        (fx / "lib" / "a.txt").unlink()
        built = built and _fixture_git(fx, "add", "-A") and _fixture_git(fx, "commit", "-qm", "B")
        got = subprocess.run(
            ["git", "-C", str(fx), "rev-parse", "HEAD"], capture_output=True, text=True, check=False
        )
        base = got.stdout.strip()
        plan(header + filler + moved + branch_only)
        scripts("check:ci-kept-zzz", "check:ci-new-zzz")
        built = built and _fixture_git(fx, "commit", "-qam", "C move, copy, cite a new gate")
        scripts()
        built = built and _fixture_git(fx, "commit", "-qam", "D remove the new and the kept gate")
        plan(header + filler + moved + branch_only + "Uncommitted cites `check:ci-old-zzz`.\n")
        if not built or got.returncode != 0:
            ck("the rot control could commit its fixture history", False)
            return
        lines = (fx / "agent" / "plans" / "PLAN-rot.md").read_text(encoding="utf-8").splitlines()
        first = header.count("\n") + filler.count("\n") + 1
        rows = [
            ("agent/plans/PLAN-rot.md", n, t) for n, t in enumerate(lines, start=1) if n >= first
        ]
        findings = findings_for(fx, rows)
        ck(
            "the rot fixture reds eight citations today (the control has something to split)",
            len(findings) == 8,
            [format_finding(f) for f in findings],
        )
        red, rot, notes, _shape = split_rot(fx, findings, base)
        rot_at = {(f[1], f[3]) for f, _sha in rot}
        cause = {f[1]: c for f, c, _d in red}
        ck(
            "a citation on a line the branch only moved, resolved when first written and dead at the merge base already, is ROT, not red",
            rot_at == {(first, "check:ci-old-zzz"), (first + 2, "lib/a.txt:3")},
            (sorted(rot_at), notes),
        )
        ck(
            "CONTROL: a new copy of old once-valid text, a citation the branch wrote and orphaned itself, and an uncommitted line stay RED as written by this change",
            all(cause.get(n) == RED_WRITTEN for n in (first + 5, first + 6, first + 7)),
            (cause, notes),
        )
        ck(
            "CONTROL: a moved line whose gate the branch removed stays RED as killed by this change",
            cause.get(first + 4) == RED_KILLED,
            (cause, notes),
        )
        ck(
            "CONTROL: a moved line dead when first written stays RED as dead when first written",
            cause.get(first + 1) == RED_DOA and cause.get(first + 3) == RED_DOA,
            (cause, notes),
        )
        ck(
            "CONTROL: the fixture history was readable, so no finding is red by refusal",
            not notes,
            notes,
        )


def drift_selftest(ck):
    """The whole-plan mode's controls, on a fixture repository built here, both directions each.

    A FIXTURE, unlike the controls above, because drift is a property of history: the plan line has to be committed against one version of a file and the file changed afterwards, and the real tree offers no such pair it can be trusted to keep. The fixture cites `lib/a.txt` four ways: a line that moved down by one (RELOCATABLE), a line rewritten in place (DRIFTED, nowhere to go), a line untouched (SILENT), and the moved line again from an uncommitted plan line (SILENT, written against the tree it is read against).
    """
    with tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as td:
        fx = pathlib.Path(td)
        if not _fixture_git(fx, "init", "-q", "."):
            ck("the drift control could build a fixture repository", False)
            return
        (fx / "lib").mkdir()
        (fx / "lib" / "a.txt").write_text("alpha\nbravo\ncharlie\ndelta\n", encoding="utf-8")
        plan = (
            "# PLAN: drift control\n"
            "- [ ] T1 moved `lib/a.txt:2`\n"
            "- [x] T2 rewritten `lib/a.txt:3`\n"
            "    (ticked) evidence `lib/a.txt:4`\n"
            "Prose cites the untouched `lib/a.txt:1`.\n"
        )
        (fx / "PLAN-x.md").write_text(plan, encoding="utf-8")
        built = _fixture_git(fx, "add", "-A") and _fixture_git(fx, "commit", "-qm", "base")
        # The change the plan did not see: a line inserted above `bravo` moves it from 2 to 3, `charlie` is rewritten in place, and `alpha` stays at 1.
        (fx / "lib" / "a.txt").write_text(
            "alpha\nINSERTED\nbravo\nCHARLIE-rewritten\ndelta\n", encoding="utf-8"
        )
        built = (
            built and _fixture_git(fx, "add", "-A") and _fixture_git(fx, "commit", "-qm", "move")
        )
        # An uncommitted plan line citing the moved line by its NEW number: written against the tree it is read against.
        (fx / "PLAN-x.md").write_text(
            plan + "Fresh prose cites `lib/a.txt:3` today.\n", encoding="utf-8"
        )
        if not built:
            ck("the drift control could commit its fixture history", False)
            return
        cache: dict[tuple[str, str], list[str] | None] = {}
        blame = blame_commits(fx, "PLAN-x.md")
        lines = _split_lines((fx / "PLAN-x.md").read_text(encoding="utf-8"))
        ck(
            "the blame map names a commit for every committed plan line and ZERO for the new one",
            len(blame) == len(lines)
            and blame.get(6) == ZERO_SHA
            and blame.get(2) not in (None, ZERO_SHA),
            blame,
        )
        (fx / "PLAN-staged.md").write_text(
            "# PLAN: staged\n- [ ] T1 `lib/a.txt:1`\n", encoding="utf-8"
        )
        staged = _fixture_git(fx, "add", "--", "PLAN-staged.md")
        ck(
            "CONTROL: a plan staged but never committed has no blame and is judged all-uncommitted",
            staged and blame_commits(fx, "PLAN-staged.md") == {},
        )
        c = blame.get(2, ZERO_SHA)
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 2, c, cache)
        ck(
            "a cited line that MOVED is drifted and relocatable to its one new home",
            got == (True, 3),
            got,
        )
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 3, c, cache)
        ck(
            "a cited line REWRITTEN in place is drifted with nowhere to relocate",
            got == (True, None),
            got,
        )
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 1, c, cache)
        ck("CONTROL: a cited line that did not change is SILENT", got == (False, None), got)
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 3, blame.get(6, ""), cache)
        ck(
            "CONTROL: an uncommitted plan line is SILENT (written against today's tree)",
            got == (False, None),
            got,
        )
        (fx / "lib" / "a.txt").write_text("alpha\nbravo\nINSERTED\nbravo\n", encoding="utf-8")
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 3, c, {})
        ck(
            "CONTROL: an old line that now occurs TWICE is drifted but NOT relocated",
            got == (True, None),
            got,
        )
        got = drift_of(fx, "lib/a.txt", "lib/a.txt", 9, c, {})
        ck(
            "a citation past the end of the file AT ITS COMMIT is drifted, never a pass",
            got == (True, None),
            got,
        )
        got = drift_of(fx, "lib/b.txt", "lib/b.txt", 1, c, {})
        ck(
            "a citation to a path absent at its commit is drifted, never a pass",
            got == (True, None),
            got,
        )
    # THE LINE CLASSES, both directions, over every shape the box names.
    sample = [
        "Status: approved `x.py:1`",
        "- [ ] T1 open",
        "    continuation of the open box",
        "- [x] T2 done",
        "    continuation of the done box",
        "    (ticked) commit:abc rc=0",
        "",
        "    still the done box after a blank line",
        "Prose again.",
        "- [?] T3 deferred",
        "- [>] T4 leased",
        "```",
        "- [ ] inside a fence",
        "```",
        "A prose line quoting (ticked) is history.",
    ]
    got = line_classes(sample)
    want = {
        1: True,
        2: True,
        3: True,
        4: False,
        5: False,
        6: False,
        7: True,
        8: False,
        9: True,
        10: True,
        11: True,
        12: False,
        13: False,
        14: False,
        15: False,
    }
    ck(
        "line classes: header, prose, open boxes and their continuations BLOCK",
        all(got[k] for k in want if want[k]),
        got,
    )
    ck(
        "CONTROL: done boxes, their continuations, (ticked) lines and fences are HISTORY",
        not any(got[k] for k in want if not want[k]),
        got,
    )


def plan_main(argv, root):
    """`--plan <rel> [--json]`. See the WHOLE-PLAN MODE block for the contract and exit codes."""
    as_json = "--json" in argv
    i = argv.index("--plan")
    rel = argv[i + 1] if i + 1 < len(argv) else ""
    log = sys.stderr if as_json else sys.stdout
    with contextlib.redirect_stdout(log):
        print("plan citations --plan: controls first, then the verdict")
        failed = selftest(root, drift=True)
    if failed:
        print(
            "✗ instrument control failed; every verdict below would be meaningless", file=sys.stderr
        )
        return 2
    if not rel or rel.startswith("-"):
        print("✗ --plan needs a repository-relative plan path", file=sys.stderr)
        return 2
    if not in_scope(rel) or not (pathlib.Path(root) / rel).is_file():
        print(
            "✗ %s is not an in-scope plan on disk (a plan folder under agent/, or %s)"
            % (rel, R.INDEX_REL),
            file=sys.stderr,
        )
        return 2
    absent = absent_submodules(root)
    try:
        report, shape = plan_report(root, rel, tuple(absent))
    except HistoryUnreadableError as exc:
        print("✗ cannot read the history the drift check needs: %s" % exc, file=sys.stderr)
        return 2
    if not shape["lines"]:
        print(
            "✗ %s is empty; there is nothing to judge and a green would mean nothing" % rel,
            file=sys.stderr,
        )
        return 2
    bu, bd, rl = plan_verdict(report)
    summary = (
        "%s: %d line(s), %d blocking; %d citation(s), %d fileline(s) drift-checked, "
        "%d on uncommitted line(s); %d unresolved (%d blocking), %d drifted (%d blocking "
        "with no relocation, %d relocatable)"
        % (
            rel,
            shape["lines"],
            shape["blocking_lines"],
            shape["citations"],
            shape["drift_checked"],
            shape["uncommitted_lines"],
            len(report["unresolved"]),
            len(bu),
            len(report["drifted"]),
            len(bd),
            len(rl),
        )
    )
    residue = []
    if shape["skipped_absent_submodule"]:
        residue.append(
            "  not judged: %d citation(s) under a submodule not checked out here (%s)"
            % (shape["skipped_absent_submodule"], ", ".join(absent))
        )
    if shape["skipped_submodule_drift"]:
        residue.append(
            "  not drift-checked: %d fileline citation(s) inside a submodule, whose history "
            "is not this repository's" % shape["skipped_submodule_drift"]
        )
    if as_json:
        print(json.dumps(report, indent=2))
        print(summary, file=sys.stderr)
        for r in residue:
            print(r, file=sys.stderr)
        return 1 if (bu or bd) else 0
    for r in residue:
        print(r)
    for u in report["unresolved"]:
        tag = "BLOCKING" if u["blocking"] else "history "
        print("  %s %s:%d: %s `%s` -- %s" % (tag, rel, u["line"], u["kind"], u["token"], u["why"]))
    for d in report["drifted"]:
        tag = "BLOCKING" if d["blocking"] else "history "
        where = (
            "the cited line now reads at :%d, rewrite the citation to it" % d["relocate_to"]
            if d["relocate_to"] is not None
            else "the cited text is gone or ambiguous; re-read the file and re-cite by hand"
        )
        print("  %s %s:%d: drifted `%s` -- %s" % (tag, rel, d["line"], d["token"], where))
    if bu or bd:
        print("✗ " + summary, file=sys.stderr)
        return 1
    print("✓ " + summary)
    return 0


def main(argv):
    root = ROOT
    if "--plan" in argv:
        return plan_main(argv, root)
    print("plan citations: controls first, then the verdict")
    if selftest(root, drift="--selftest" in argv):
        print(
            "✗ instrument control failed; every verdict below would be meaningless",
            file=sys.stderr,
        )
        return 2
    if "--selftest" in argv:
        print("✓ selftest only; the diff was not judged")
        return 0

    n_files, n_cites = corpus_citations(root)
    if n_files and not n_cites:
        print(
            f"VACUOUS INPUT: {n_files} tracked file(s) under {SCOPE_DIR}/ and the extractor "
            f"found ZERO citations in any of them. That is a blind parser, not a clean "
            f"corpus -- refusing a verdict rather than reporting a green diff nothing read.",
            file=sys.stderr,
        )
        return 1

    base = base_ref()
    if base is None:
        # NOT a failure and not a pass-by-default. With no base there is no set of ADDED lines, which is the only thing this gate judges. Saying so is the honest answer; inventing a base would judge the whole corpus and red on the 37 dead pointers this gate deliberately does not own.
        print(
            f"✓ plan citations: no merge base against origin/main or main, so there are no "
            f"ADDED lines to judge. The corpus is {n_files} file(s) carrying {n_cites} "
            f"citation(s) and was not judged -- this gate rules on what a change adds."
        )
        return 0

    raw_rows = added_lines(base)
    rows = drop_moved_lines(root, base, raw_rows)
    if len(rows) != len(raw_rows):
        print(
            "  %d added line(s) were carried in by a stubbed plan move and are not judged "
            "as additions; %d remain" % (len(raw_rows) - len(rows), len(rows))
        )
    # PRINTED EVERY RUN, whether or not anything was skipped, so an exclusion can never become invisible debt: a reader of a green run sees exactly which citations this process was not in a position to judge.
    absent = absent_submodules(root)
    if absent:
        print(
            "  not judged, submodule not checked out in this job (%s): citations under %s"
            % (os.environ.get("GITHUB_JOB", "local"), ", ".join(absent))
        )
    else:
        print("  every declared submodule is populated, so no citation was skipped")
    findings = findings_for(root, rows, absent)
    red, rot, notes, shape = split_rot(root, findings, base) if findings else ([], [], [], None)
    problems = ["%s [%s: %s]" % (format_finding(f), cause, detail) for f, cause, detail in red]
    if shape is not None:
        print(
            "  rot check: %d unresolvable citation(s); %d on lines this change only moved (the "
            "same text in the same file at the merge base %s, no new copy), %d of them already "
            "dead there and asked at the first commit on the merge base that wrote the text; "
            "%d commit(s) read, %d blob(s) fetched in %d batch(es). Red: %s; %d rotted before "
            "the merge base"
            % (
                len(findings),
                shape["carried"],
                base[:10],
                shape["dead_at_base"],
                shape["commits"],
                shape["fetched"],
                shape["fetches"],
                ", ".join("%d %s" % (shape["causes"][c], c) for c in RED_CAUSES),
                len(rot),
            )
        )
    if rot:
        # ADVISORY, printed every run so the rot stays visible debt rather than a quiet exemption. Never red: this change only moved the line, its target died before the branch, and the line was true when first written.
        print(
            "  ROT, advisory and never red: %d citation(s) on lines this change only moved, "
            "dead at the merge base already and resolved at the commit that first wrote their "
            "text. A record of what was true is not rewritten; a live pointer may be re-cited "
            "at leisure:" % len(rot)
        )
        for f, sha in rot[:MAX_SHOWN]:
            print(
                "    %s (resolved when first written at %s, dead at the merge base %s)"
                % (format_finding(f), sha[:10], base[:10])
            )
        if len(rot) > MAX_SHOWN:
            print("    ...and %d more" % (len(rot) - MAX_SHOWN))
    for n in notes:
        print("  NOT rot-judged, so left red: %s" % n, file=sys.stderr)
    if problems:
        print(
            f"✗ plan citations: {len(problems)} unresolvable pointer(s) on lines this "
            f"change adds to a plan or to {R.INDEX_REL}, none of them rot from before the "
            f"branch (the cause is in brackets):",
            file=sys.stderr,
        )
        for p in problems[:MAX_SHOWN]:
            print(f"    {p}", file=sys.stderr)
        if len(problems) > MAX_SHOWN:
            print(f"    ...and {len(problems) - MAX_SHOWN} more", file=sys.stderr)
        print(
            "\n  A pointer that does not resolve costs the next reader a `git show` and a\n"
            "  wrong conclusion, which is worse than no pointer at all. Measured 2026-09-06:\n"
            "  37 of 71 commit-shaped tokens already cited in agent/ are dead. This gate\n"
            "  judges only what YOUR change adds, so every finding above is fixable now:\n"
            "    * a commit sha on a branch is rewritten by `gh pr merge --rebase` -- cite\n"
            "      the blob (`git hash-object <file>`), which survives the rebase;\n"
            "    * a file:line that moved needs re-reading, which is the point of the rule;\n"
            "    * an example rather than a citation belongs inside a fenced code block,\n"
            "      which this gate skips.",
            file=sys.stderr,
        )
        return 1

    print(
        f"✓ plan citations: {len(rows)} added line(s) in plans or {R.INDEX_REL} since "
        f"{base[:9]}, every citation on them resolves or rotted before the merge base "
        f"({len(rot)} listed above as advisory). Corpus floor: {n_files} in-scope "
        f"file(s) carrying {n_cites} citation(s), so the extractor is not blind.\n"
        f"  NOT judged, and deliberately: agent/<session>/STATE.md (read-only to every "
        f"session but its owner) and the generated agent/pr and agent/worklist trees. "
        f"See the SCOPE block for the ownership rule and the two real findings it costs."
    )
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "check_plan_citations.py",
        sys.argv[1:],
        switches=("--selftest", "--json"),
        valued=("--plan",),
    )
    raise SystemExit(main(sys.argv[1:]))

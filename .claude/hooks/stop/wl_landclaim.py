"""THE LANDED-CLAIM GUARD (operator rulings ASKED:2026-12-08T10:5xZ, R1-R4; worklist #634790e4).

THE INCIDENT. Six worklist items leased `worker:land:<lease>` were hand-ticked "landed <lease> as commit:<sha>" with shas found by a text grep, while their leases still held 1, 13, 5 and 1 unlanded commits. The tick verb checked the evidence's SHAPE only, so a real sha that belonged to another lease, or to no lease, closed the item.

THE RULINGS, and where each is enforced here:

    R1  Records decide. An item bound to a lease closes only when the landing records show every commit of that lease landed, whatever the note says. The bound leases are every `land:<id>` in the item's lease history (`lease_workers`, wl_store), so a release before the tick, or a re-lease to the lead, still binds. `count` reads them; `tick_refusal` refuses.
    R2  Never-land. A bound lease that will never land closes the item only with a `never-land:<lease>` token AND one of: a never hold whose `--by` names a lease that itself passes R1 (or an ASKED: the transcript verifies), a verified ASKED: in the evidence, a landed commit carrying `Supersedes-Lease: <lease>`, or superseded-ledger `dropped` rows covering every unlanded commit. A `--never` hold without `--by` admits only with its written reason and evidence saying `held never` or `never held` (hyphen or space). `never_land`.
    R3  Gone lease. A lease with no tree and no pin left closes its item only with a trace: a `Lease: <id>` trailer commit on the live tip of the console or a submodule, a superseded-ledger row naming the lease, or a gc `rediacc-lease-collected.jsonl` row (written under the git common dir by the lease collector from 2026-12-08). No trace refuses; a verified ASKED: is the exit. `trace`.
    R4  Scope. `--plan-tick` refuses a box IN-FLIGHT in a lease that holds unlanded commits unless that lease is held never-land with a superseder R2 admits (`--never --by` naming a lease that passes R1, a landed `commit:<sha>` or an `ASKED:` ruling; a bare `--never`, an unlanded superseder or a `do not land` reason alone admits nothing) (`plantick_refusal`, called from wl_planrec.plan_tick), and the Stop hook lists every ticked item of the session whose bound lease still holds unlanded commits (`audit`), so each gets a new open item.

THE CLAIM CHECK (C). Evidence that claims "landed <lease>" must cite only commits OF that lease: a commit whose `Lease:` trailer is the id (the land run stamps every pick, submodule and migration picks included), one whose `(cherry picked from commit <sha>)` line names one of the lease's own commits (base..HEAD, the pin, the heads a refresh replaced), a superseded-ledger landed sha of that lease, or a console commit that moves a gitlink over such a commit. A pick line alone is never enough: three of the four incident shas were real picks of other leases.

THE COUNT (A). `wl_worktrees._unlanded_detail` with no pending waiver (a `pending:<lease>` row waives while the other lease lives, which is no landing of this one) and with `-x` lines read only on the live tip's own history, never on `--branches`: a pick on a side branch lands nothing. Four states: unlanded N, landed, gone, unknown. Unknown refuses and names the probe that failed, so a blind reading never closes an item.

Pure apart from git and the record files it reads; it never writes. The verbs call it after their own gates, and a call that raises is a refusal there, never a pass.
"""

import json
import pathlib
import re
from typing import Any, cast

import wl_core as C
import wl_worktrees as W

LAND_PREFIX = "land:"
STATE_UNLANDED = "unlanded"
STATE_LANDED = "landed"
STATE_GONE = "gone"
STATE_UNKNOWN = "unknown"

LEASE_TRAILER = "Lease"
SUPERSEDES_TRAILER = "Supersedes-Lease"
# gc's record of a lease it collected, one JSON row per lease (`id`, `time`, `why`, `landed`), directly under the git common dir. Mirrors COLLECTED_LEDGER in `.ci/rediacc_ci/dev/worktree_lease.py`, which writes it.
COLLECTED_LOG = "rediacc-lease-collected.jsonl"
IN_FLIGHT = "IN-FLIGHT"

ID_CHARS = r"[A-Za-z0-9][A-Za-z0-9._-]*"
CLAIM_RE = re.compile(r"(?<![\w-])landed\s+(?:lease\s+)?(" + ID_CHARS + ")", re.IGNORECASE)
# A never hold with a written reason and no `--by` settles its items when the tick's evidence names the retirement.
RETIRED_RE = re.compile(r"\bheld[\s-]+never\b|\bnever[\s-]+held\b", re.IGNORECASE)
NEVER_LAND_RE = re.compile(r"(?<![\w-])never-land:(" + ID_CHARS + ")")
# The tick verb's own `commit:<sha>` form (wl_cli.COMMIT_REF_RE).
COMMIT_REF_RE = re.compile(r"(?<![\w-])commit:([0-9a-fA-F]{7,40})(?![\w])")
PICKED_RE = re.compile(r"\(cherry picked from commit ([0-9a-f]{40})\)")
BY_COMMIT_RE = re.compile(r"^commit:([0-9a-fA-F]{10,40})$")
LANDED_MARK_RE = re.compile(
    r"\(cherry picked from commit [0-9a-f]{7,40}\)|^Lease: |after lease batch|\A[a-z]+\([^)\n]*\): land lease (\S+) commits[ \t]*\n\nSubmodule \S+ landed [0-9a-f]{7,40}(?:, [0-9a-f]{7,40})* from lease \1\.[ \t]*$",
    re.MULTILINE,
)
ASKED_RE = re.compile(r"\bASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z")
# A claimed token is a lease when the tree knows it, the item is bound to it, or it has a lease id's shape: `<session8>-<n>` or `agent-<hex>`.
LEASE_SHAPE = re.compile(r"^(?:[0-9a-f]{8}-\d+|agent-[0-9a-f]{6,})$")
SHA_SHOWN = 12


def bound_leases(rec):
    """Every lease id an item was ever leased to as `land:<id>`, in first-lease order (R1): the lease history first, then the current worker."""
    out = []
    for worker in [*(rec.get("lease_workers") or []), rec.get("worker") or ""]:
        w = str(worker or "")
        w = w.removeprefix("worker:")
        if w.startswith(LAND_PREFIX) and len(w) > len(LAND_PREFIX):
            lease_id = w[len(LAND_PREFIX) :]
            if lease_id not in out:
                out.append(lease_id)
    return out


def _clean(token):
    return token.rstrip(".,;:)")


def _read_jsonl(path):
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8")
    except OSError:
        return []
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


class Reader:
    """One checkout's lease facts, read once: the world (`wl_worktrees.read_world`), the superseded ledger, gc's collected log, and the checkouts (console and each submodule) commits are probed in. `doubt` names why the submodule list did not read, "" when it did."""

    def __init__(self, root, world=None):
        self.root = pathlib.Path(root)
        self.world = world if world is not None else W.read_world(self.root)
        dirs = C._git_dirs(self.root) if (self.root / ".git").exists() else None
        self.common = dirs[1] if dirs else None
        self.ledger = W.ledger_rows(self.root)
        self.collected = _read_jsonl(self.common / COLLECTED_LOG) if self.common else []
        landing = C.landing_record(self.root)
        self.landing_branch = landing["branch"] if landing else ""
        self.checkouts = [(W.CONSOLE, self.root)]
        # Why the submodule checkouts could not be listed, "" when they were: a claim or trace that finds nothing in the console alone names it rather than reading as absent.
        subs, self.doubt = _submodules(self.root)
        for rel, _branch in subs:
            path = self.root / rel
            if (path / ".git").exists():
                self.checkouts.append((rel, path))
        self._counts = {}
        self._own = {}

    # ------------------------------------------------------------ the count (A)

    def known(self, lease_id):
        """True when anything in the checkout names the lease: a record, a tree, a pin, a ledger row or a collected row."""
        w = self.world
        return bool(
            lease_id in w["records"]
            or lease_id in w["leases"]
            or lease_id in w["pins"]
            or any(str(r.get("lease") or "") == lease_id for r in self.ledger)
            or any(self._collected_id(r) == lease_id for r in self.collected)
        )

    @staticmethod
    def _collected_id(row):
        return str(row.get("id") or row.get("lease") or "")

    def _stores(self):
        return dict(W.stores(self.common)) if self.common else {}

    def count(self, lease_id):
        """{"state", "n", "commits": {repo: [sha]}, "pending": [(sha, lease)], "probe"} for one lease (count A)."""
        if lease_id not in self._counts:
            self._counts[lease_id] = self._count(lease_id)
        return self._counts[lease_id]

    def _count(self, lease_id):
        def unknown(why):
            return {"state": STATE_UNKNOWN, "n": 0, "commits": {}, "pending": [], "probe": why}

        w = self.world
        record = w["records"].get(lease_id)
        if isinstance(record, dict) and record.get("broken"):
            return unknown("the lease record %s.json could not be read" % lease_id)
        if self.common is None:
            return unknown("%s is not a git checkout the lease store can be read from" % self.root)
        repos = dict(w["leases"].get(lease_id) or {})
        pins = w["pins"].get(lease_id) or {}
        if not repos and not pins:
            if w["doubts"]:
                return unknown("; ".join(w["doubts"]))
            return {"state": STATE_GONE, "n": 0, "commits": {}, "pending": [], "probe": ""}
        if not repos:
            # A pin with no tree: its commits are still readable from the store itself.
            stores = self._stores()
            for repo in pins:
                if repo not in stores:
                    return unknown(
                        "the store of %s holding the pin of %s is gone" % (repo, lease_id)
                    )
                repos[repo] = {"path": str(stores[repo]), "head": ""}
        base = (record or {}).get("base") or {}
        tips = w["tips"]
        if self.landing_branch and str((record or {}).get("cut_from") or "") == self.landing_branch:
            tips, why = W.landing_tips(repos, self.landing_branch)
            if why:
                return unknown(why)
        commits = {}
        for repo in sorted(repos):
            row = repos[repo]
            tip = tips.get(repo, "")
            if not tip:
                return unknown("no live tip is known for %s, so its picks cannot be read" % repo)
            got = W._unlanded_detail(
                row["path"],
                row["head"],
                pins.get(repo, ""),
                tip,
                base.get(repo, ""),
                frozenset(),
                branches=False,
            )
            if got is None:
                return unknown("git could not read the landing of %s in %s" % (lease_id, repo))
            if got["left"]:
                commits[repo] = list(got["left"])
        flat = {sha for shas in commits.values() for sha in shas}
        pending = [
            (str(r.get("sha")), str(r.get("pending")))
            for r in self.ledger
            if r.get("pending") and not r.get("landed") and str(r.get("sha") or "") in flat
        ]
        n = len(flat)
        return {
            "state": STATE_UNLANDED if n else STATE_LANDED,
            "n": n,
            "commits": commits,
            "pending": pending,
            "probe": "",
        }

    # ------------------------------------------------------------ the claim check (C)

    def own_commits(self, lease_id):
        """{repo: set of full shas} the lease itself made (base..HEAD, base..pin and base..each head a refresh replaced), or {} when the lease has no tree or pin left. A repo with no recorded base contributes nothing: without it every commit of history would read as the lease's."""
        if lease_id in self._own:
            return self._own[lease_id]
        w = self.world
        record = w["records"].get(lease_id)
        record = record if isinstance(record, dict) and not record.get("broken") else {}
        base = record.get("base") or {}
        replaced = record.get("refresh_replaced") or {}
        repos = dict(w["leases"].get(lease_id) or {})
        pins = w["pins"].get(lease_id) or {}
        stores = self._stores()
        out = {}
        for repo in sorted(set(repos) | set(pins)):
            path = (repos.get(repo) or {}).get("path") or str(stores.get(repo) or "")
            if not path or not base.get(repo):
                continue
            refs = [
                (repos.get(repo) or {}).get("head") or "",
                pins.get(repo, ""),
                *[str(s) for s in replaced.get(repo) or [] if s],
            ]
            shas = set()
            for ref in dict.fromkeys(r for r in refs if r):
                text = W._git(path, "rev-list", ref, "^" + base[repo])
                if text:
                    shas.update(text.split())
            out[repo] = shas
        self._own[lease_id] = out
        return out

    def resolve(self, sha):
        """[(repo, path, full sha)] of every checkout that holds `sha` as a commit."""
        hits = []
        for repo, path in self.checkouts:
            full = W._git(path, "rev-parse", "--verify", "--quiet", sha + "^{commit}")
            if full and full.strip():
                hits.append((repo, path, full.strip()))
        return hits

    def _trailers(self, path, sha, key):
        text = W._git(path, "log", "-1", "--format=%%(trailers:key=%s,valueonly)" % key, sha)
        return [ln.strip() for ln in (text or "").splitlines() if ln.strip()]

    def _of_lease(self, repo, path, full, lease_id, own):
        if lease_id in self._trailers(path, full, LEASE_TRAILER):
            return True
        if full in own.get(repo, set()):
            return True
        body = W._git(path, "log", "-1", "--format=%B", full) or ""
        if any(m.group(1) in own.get(repo, set()) for m in PICKED_RE.finditer(body)):
            return True
        for row in self.ledger:
            if str(row.get("lease") or "") != lease_id:
                continue
            for part in str(row.get("landed") or "").split("+"):
                if part and (full.startswith(part) or part.startswith(full)):
                    return True
        return False

    def _gitlinks(self, full):
        """[(submodule path, old sha, new sha)] for every gitlink `full` moves against its first parent."""
        text = W._git(self.root, "diff-tree", "-r", "--raw", "--no-commit-id", "--root", full)
        out = []
        for line in (text or "").splitlines():
            meta, _tab, rel = line.partition("\t")
            fields = meta.split()
            if len(fields) >= 4 and "160000" in (fields[0].lstrip(":"), fields[1]):
                out.append((rel, fields[2], fields[3]))
        return out

    def belongs(self, sha, lease_id):
        """True when `sha` is a commit of `lease_id` by one of the claim check's routes."""
        own = self.own_commits(lease_id)
        for repo, path, full in self.resolve(sha):
            if self._of_lease(repo, path, full, lease_id, own):
                return True
            if repo != W.CONSOLE:
                continue
            for rel, old, new in self._gitlinks(full):
                sub = self.root / rel
                if not (sub / ".git").exists():
                    continue
                span = [new] if set(old) == {"0"} else ["%s..%s" % (old, new)]
                listed = W._git(sub, "rev-list", *span)
                for inner in (listed or "").split():
                    if self._of_lease(rel, sub, inner, lease_id, own):
                        return True
        return False

    def claims(self, text, bound=()):
        """The lease ids `text` claims landed: each `landed <id>` whose id the tree knows, the item is bound to, or that has a lease id's shape."""
        out = []
        for m in CLAIM_RE.finditer(text or ""):
            token = _clean(m.group(1))
            if (
                token
                and token not in out
                and (token in bound or LEASE_SHAPE.match(token) or self.known(token))
            ):
                out.append(token)
        return out

    def claim_problem(self, text, bound=()):
        """ "" when every `commit:<sha>` of a "landed <lease>" claim is a commit of a claimed lease, else the refusal line."""
        leases = self.claims(text, bound)
        shas = [m.group(1).lower() for m in COMMIT_REF_RE.finditer(text or "")]
        if not leases or not shas:
            return ""
        for sha in shas:
            if not any(self.belongs(sha, lease_id) for lease_id in leases):
                return (
                    "the evidence claims %s landed and cites commit:%s, which is no commit of %s: "
                    "neither its `Lease:` trailer, nor a `(cherry picked from commit ...)` line naming "
                    "one of the lease's own commits, nor a superseded-ledger landed sha of the lease, "
                    "nor a gitlink move over such a commit. Cite the lease's own landed pick (the "
                    "`land` run prints each as `step pick ... rc=0`), never a sha found by a text search.%s"
                    % (
                        " and ".join(leases),
                        sha,
                        " or ".join(leases),
                        " Only the console was probed: %s." % self.doubt if self.doubt else "",
                    )
                )
        return ""

    # ------------------------------------------------------------ traces (R3) and never-land (R2)

    def _tip_commits(self, key, lease_id):
        """[(repo, sha)] of commits on each checkout's live history whose `<key>:` trailer is `lease_id`, or (None, why) for a probe that failed."""
        found = []
        for repo, path in self.checkouts:
            tip = self.world["tips"].get(repo) if repo == W.CONSOLE else ""
            text = W._git(
                path,
                "log",
                "-F",
                "--grep=%s: %s" % (key, lease_id),
                "--format=%H%x00%(trailers:key=" + key + ",valueonly)%x1e",
                tip or "HEAD",
            )
            if text is None:
                return None, "git log for a `%s: %s` trailer failed in %s" % (key, lease_id, repo)
            for chunk in text.split("\x1e"):
                sha, _nul, values = chunk.strip("\n").partition("\x00")
                if sha.strip() and lease_id in [v.strip() for v in values.splitlines()]:
                    found.append((repo, sha.strip()))
        return found, ""

    def trace(self, lease_id):
        """(what traces the gone lease, "") or ("", "") for none, or ("", why) for a probe that failed (R3), the unread submodule list (`doubt`) included when nothing in the console traces it."""
        for row in self.collected:
            if self._collected_id(row) == lease_id:
                return "gc's rediacc-lease-collected.jsonl row (%s)" % (
                    row.get("why") or "no reason given"
                ), ""
        for row in self.ledger:
            if str(row.get("lease") or "") == lease_id:
                return "a superseded-ledger row for %s" % str(row.get("sha") or "")[:SHA_SHOWN], ""
        found, why = self._tip_commits(LEASE_TRAILER, lease_id)
        if why:
            return "", why
        if found:
            return "the stamped commit %s in %s" % (found[0][1][:SHA_SHOWN], found[0][0]), ""
        return "", self.doubt

    def passes_r1(self, lease_id):
        """(True, "") when the lease landed or is gone with a trace, else (False, why)."""
        got = self.count(lease_id)
        if got["state"] == STATE_LANDED:
            return True, ""
        if got["state"] == STATE_GONE:
            desc, why = self.trace(lease_id)
            if desc:
                return True, ""
            return False, why or "%s is gone with no trace of its landing" % lease_id
        if got["state"] == STATE_UNKNOWN:
            return False, "%s could not be read (%s)" % (lease_id, got["probe"])
        return False, "%s holds %d unlanded commit(s)" % (lease_id, got["n"])

    def superseder_problem(self, by):
        """ "" when a never hold's `--by` is a superseder R2 admits without a transcript: a lease that passes R1, or a landed `commit:<sha>`; an `ASKED:` ruling stands as the hold verb recorded it (R2 verifies it against the transcript at the item tick). Else why not."""
        if ASKED_RE.match(by):
            return ""
        if BY_COMMIT_RE.match(by):
            return self._by_commit_problem(by)
        return self.passes_r1(by)[1] or ""

    def _by_commit_problem(self, by):
        """ "" when `commit:<sha>` is an ancestor of the live tip and carries a pick record, a `Lease:` trailer or a land-batch subject (the rule of worktree_lease._by_commit_problem), else why not."""
        sha = cast("re.Match[str]", BY_COMMIT_RE.match(by)).group(1)
        tip = self.world["tips"].get(W.CONSOLE) or "HEAD"
        full = (
            W._git(self.root, "rev-parse", "--verify", "--quiet", sha + "^{commit}") or ""
        ).strip()
        if not full:
            return "no such commit"
        if (W._git(self.root, "merge-base", full, tip) or "").strip() != full:
            return "it is not an ancestor of the live tip"
        message = W._git(self.root, "show", "-s", "--format=%B", full) or ""
        if not LANDED_MARK_RE.search(message):
            return "it carries no pick record, `Lease:` trailer or land-batch subject"
        return ""

    def never_land(self, lease_id, text, asked):
        """(admitted, why) for closing an item on a lease that never lands (R2). `asked(text)` is True when an ASKED: in `text` is verified against the lead's transcript."""
        tokens = [_clean(m.group(1)) for m in NEVER_LAND_RE.finditer(text or "")]
        hold = self.world["holds"].get(lease_id) or {}
        # A lease held never with a written reason is retired (#3090c862): evidence that says `held never` closes its items without the token.
        if (
            lease_id not in tokens
            and hold.get("never")
            and not hold.get("by")
            and str(hold.get("reason") or "").strip()
            and RETIRED_RE.search(text or "")
        ):
            return True, ""
        if lease_id not in tokens:
            return False, ""
        why = []
        if hold.get("never") and hold.get("by"):
            by = str(hold["by"])
            if ASKED_RE.match(by):
                if asked(by):
                    return True, ""
                why.append("its never hold names %s, which the transcript does not verify" % by)
            elif BY_COMMIT_RE.match(by):
                because = self._by_commit_problem(by)
                if not because:
                    return True, ""
                why.append("its never hold names %s, but %s" % (by, because))
            else:
                ok, because = self.passes_r1(by)
                if ok:
                    return True, ""
                why.append("its never hold names the superseder %s, but %s" % (by, because))
        elif (
            hold.get("never")
            and str(hold.get("reason") or "").strip()
            and RETIRED_RE.search(text or "")
        ):
            return True, ""
        elif hold.get("never"):
            why.append(
                "its never hold names no superseder: a bare --never admits nothing unless the evidence says `held never` or `never held`, so name it with "
                "./run.sh worktree hold %s --never --by <lease|ASKED:...> --reason <why>" % lease_id
            )
        if ASKED_RE.search(text or "") and asked(text):
            return True, ""
        found, probe = self._tip_commits(SUPERSEDES_TRAILER, lease_id)
        if probe:
            why.append(probe)
        elif found:
            return True, ""
        got = self.count(lease_id)
        flat = {sha for shas in got["commits"].values() for sha in shas}
        dropped = {
            str(r.get("sha") or "")
            for r in self.ledger
            if r.get("dropped") and str(r.get("lease") or "") == lease_id
        }
        if flat and flat <= dropped:
            return True, ""
        if flat & dropped:
            why.append(
                "gc --drop rows cover %d of its unlanded commits and every one must be covered"
                % len(flat & dropped)
            )
        return False, "; ".join(why) or (
            "never-land:%s carries no admission: no never hold naming a landed superseder, no "
            "verified ASKED:, no landed `Supersedes-Lease: %s` commit and no gc --drop rows"
            % (lease_id, lease_id)
        )


def _submodules(root):
    """([(path, branch)] of the submodules `.gitmodules` lists, "") or ([], why) when the file exists and cannot be read. No `.gitmodules` is a checkout with no submodule, not a doubt."""
    import wl_git

    path = pathlib.Path(root) / ".gitmodules"
    if not path.exists():
        return [], ""
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        return [], "%s could not be read (%s: %s), so no submodule checkout was probed" % (
            path,
            type(exc).__name__,
            exc,
        )
    return wl_git.parse_gitmodules(text), ""


def _shas_line(commits):
    parts = []
    for repo in sorted(commits):
        shas = commits[repo]
        shown = ", ".join(s[:SHA_SHOWN] for s in shas[:5]) + (" ..." if len(shas) > 5 else "")
        parts.append("%s: %s" % (repo, shown))
    return "; ".join(parts)


def unlanded_text(lease_id, got, me="<me>"):
    """The refusal line for a lease holding unlanded commits: the lease, "N unlanded", the commits, any pending waiver's other lease, and the three exits."""
    text = "lease %s holds %d unlanded commit(s) (%s)." % (
        lease_id,
        got["n"],
        _shas_line(got["commits"]),
    )
    for sha, other in got["pending"]:
        text += (
            " %s is waived only as pending:%s, a waiver that lasts while %s lives and is no "
            "landing of %s." % (sha[:SHA_SHOWN], other, other, lease_id)
        )
    text += (
        " The landing records decide, whatever the note says (R1). Exits: land it "
        "(./run.sh worktree land %s --all --me %s); record a squash or redo that already landed "
        "(./run.sh worktree gc --id %s --superseded-by <lease sha>=<landed sha> --write); or close "
        "it never-land with `never-land:%s` in the evidence beside a never hold naming a landed "
        "superseder (./run.sh worktree hold %s --never --by <lease> --reason <why>), a verified "
        "ASKED:, a landed `Supersedes-Lease: %s` commit, or gc --drop rows for every commit."
        % (lease_id, me, lease_id, lease_id, lease_id, lease_id)
    )
    return text


def tick_refusal(root, rec, text, asked=lambda _t: False, me="<me>", reader=None):
    """ "" when a tick of `rec` with evidence `text` is admitted by R1-R3 and the claim check, else the refusal (one line per problem). Cheap for an item bound to no lease that claims none: nothing is read."""
    bound = bound_leases(rec)
    if not bound and not CLAIM_RE.search(text or ""):
        return ""
    r = reader if reader is not None else Reader(root)
    problems = []
    for lease_id in bound:
        got = r.count(lease_id)
        state = got["state"]
        if state == STATE_LANDED:
            continue
        if state == STATE_UNKNOWN:
            problems.append(
                "lease %s could not be read (%s), so its landing is unknown and the tick is not "
                "admitted." % (lease_id, got["probe"])
            )
            continue
        if state == STATE_GONE:
            desc, why = r.trace(lease_id)
            if desc or (ASKED_RE.search(text or "") and asked(text)):
                continue
            if why:
                problems.append(
                    "lease %s is gone and its trace could not be read (%s)." % (lease_id, why)
                )
            else:
                problems.append(
                    "lease %s is gone (no tree, no pin) and nothing traces its landing: no "
                    "`Lease: %s` commit on the live tip, no superseded-ledger row and no gc "
                    "rediacc-lease-collected.jsonl row (R3). The exit is the operator's answer, an ASKED:<minute>Z "
                    "the transcript verifies." % (lease_id, lease_id)
                )
            continue
        ok, why = r.never_land(lease_id, text, asked)
        if ok:
            continue
        line = unlanded_text(lease_id, got, me)
        if why:
            line += " never-land:%s is not admitted: %s." % (lease_id, why)
        problems.append(line)
    claim = r.claim_problem(text, bound)
    if claim:
        problems.append(claim)
    return "\n".join(problems)


def lease_worker_refusal(root, lease_id, reader=None):
    """ "" when `worker:land:<lease_id>` names a lease holding unlanded commits, else why the lease is refused."""
    r = reader if reader is not None else Reader(root)
    got = r.count(lease_id)
    if got["state"] == STATE_UNLANDED:
        return ""
    if got["state"] == STATE_UNKNOWN:
        return "lease %s could not be read (%s), so nothing shows a landing waits on it" % (
            lease_id,
            got["probe"],
        )
    if got["state"] == STATE_GONE:
        return (
            "lease %s has no tree and no pin in this checkout (gone, or never cut), so no landing "
            "can wait on it: tick the item with the landing's evidence instead" % lease_id
        )
    return (
        "lease %s holds no unlanded commit, so no landing waits on it: tick the item with the "
        "lease's landed pick as evidence instead" % lease_id
    )


def _never_hold(hold):
    """True for a `./run.sh worktree hold --never --by <superseder>` record. A bare `--never`, or a `do not land` reason with no never flag, admits nothing (R2): free text never closes a box."""
    return isinstance(hold, dict) and bool(hold.get("never")) and bool(str(hold.get("by") or ""))


def plantick_refusal(root, rel, sig, rows=None, holds=None, reader=None):
    """ "" unless box `sig` of plan `rel` is IN-FLIGHT in a lease holding unlanded commits that is not held never-land with a superseder R2 admits (`_never_hold`, then `Reader.superseder_problem`, R4), else the refusal. `rows` is `wl_boxaudit.bindings(root)` and `holds` the lease holds (`wl_worktrees.read_world(root)["holds"]`, which carry the `never` and `by` fields; a row's own `hold` carries only an item and a reason and admits nothing), each read here when not given."""
    if rows is None:
        import wl_boxaudit

        rows = wl_boxaudit.bindings(root)
    name = str(rel).rsplit("/", 1)[-1]
    row = next(
        (v for (plan, s), v in rows.items() if s == sig and str(plan).rsplit("/", 1)[-1] == name),
        None,
    )
    if not row or row.get("state") != IN_FLIGHT:
        return ""
    commits = row.get("commits")
    n = sum(len(v) for v in commits.values()) if isinstance(commits, dict) else int(commits or 0)
    if not n:
        return ""
    lease_id = str(row.get("lease") or "")
    if holds is None:
        holds = W.read_world(root)["holds"]
    hold = holds.get(lease_id)
    because = ""
    if _never_hold(hold):
        r = reader if reader is not None else Reader(root)
        because = r.superseder_problem(str(hold["by"]))
        if not because:
            return ""
        because = "; its never hold names %s, but %s" % (hold["by"], because)
    return (
        "box %s of %s is IN-FLIGHT in lease %s, which holds %d unlanded commit(s)%s (R4): the box "
        "closes when that lease lands (./run.sh worktree land %s --all --me <me>, whose ticks step "
        "ticks it), or once the lease is held never-land (./run.sh worktree hold %s --never --by "
        "<superseder> --reason 'do not land: <why>')."
        % (sig, rel, lease_id, n, because, lease_id, lease_id)
    )


OPEN_STATES = (" ", "?", ">")


def _names_lease(text, lease_id):
    """True when `text` names `lease_id` as a whole token: `d778be9d-1104` does not name `d778be9d-110`, and a trailing sentence period still ends the id."""
    return bool(
        re.search(
            r"(?<![A-Za-z0-9._-])" + re.escape(lease_id) + r"(?!\.?[A-Za-z0-9_-])", text or ""
        )
    )


def _never_exit(r, lease_id, text):
    """True when the lease will never land by an exit the tick gate admits (R2): its never hold names a superseder `superseder_problem` admits, or the tick's `text` carries `never-land:<lease>` and `never_land` admits it (landed `Supersedes-Lease:` commit, gc --drop rows, never hold). An `ASKED:` is not verified here, since the audit has no transcript: a hold that names one stands as the hold verb recorded it."""
    hold = r.world["holds"].get(lease_id) or {}
    if hold.get("never") and hold.get("by") and not r.superseder_problem(str(hold["by"])):
        return True
    if lease_id in [_clean(m.group(1)) for m in NEVER_LAND_RE.finditer(text or "")]:
        return r.never_land(lease_id, text, lambda _t: False)[0]
    return False


def audit(root, items, session_id, reader=None):
    """[{"item", "lease", "n"}] for every ticked item of `session_id` bound to a lease that still holds unlanded commits, when no open item is bound to or names that lease (R4). A lease held never-land with a superseder R2 admits, or named by the item's own `never-land:<lease>` evidence that R2 admits, is not listed (`_never_exit`). Only leases with a tree or a pin are read: a gone lease holds nothing to count."""
    candidates: list[Any] = []
    for rec in items or ():
        if rec.get("state") != "x" or not C.owned_by_me(rec.get("owner"), session_id):
            continue
        candidates.extend((rec, lease_id) for lease_id in bound_leases(rec))
    if not candidates:
        return []
    r = reader if reader is not None else Reader(root)
    reopened = set()
    # Each distinct lease id once, and the regex only where the id occurs as a substring at all, which it must for `_names_lease` to match: the same answer as every (open item, candidate) pair through the regex, which on 2026-12-12 was 2,703 open items times 945 candidates, 2.55 M regex searches and 540 s of one stop.
    candidate_ids = list(dict.fromkeys(lid for _r, lid in candidates))
    for rec in items or ():
        if rec.get("state") in OPEN_STATES:
            reopened.update(bound_leases(rec))
            # A writer agent's lease is `agent-<its id>`: an open item of this session leased to that writer tracks the follow-up commit it makes there, so the tick it follows claimed nothing false. Liveness is not read here: the open item's own liveness ladder chases a writer that died.
            worker = str(rec.get("worker") or "").removeprefix("worker:")
            if (
                worker
                and not worker.startswith(LAND_PREFIX)
                and C.owned_by_me(rec.get("owner"), session_id)
            ):
                reopened.add("agent-" + worker)
            text = str(rec.get("text") or "")
            reopened.update(
                lid
                for lid in candidate_ids
                if lid not in reopened and lid in text and _names_lease(text, lid)
            )
    out = []
    seen = set()
    for rec, lease_id in candidates:
        if lease_id in reopened or (rec["id"], lease_id) in seen:
            continue
        if lease_id not in r.world["leases"] and lease_id not in r.world["pins"]:
            continue
        got = r.count(lease_id)
        if got["state"] == STATE_UNLANDED and not _never_exit(
            r, lease_id, str(rec.get("text") or "")
        ):
            seen.add((rec["id"], lease_id))
            out.append({"item": rec["id"], "lease": lease_id, "n": got["n"]})
    return out


def audit_text(rows, me):
    """The Stop hook's block text for `audit`'s rows: each ticked item, its lease and count, and the two commands that track the landing again."""
    lines = [
        "TICKED WITH UNLANDED COMMITS (operator ruling R4 of 2026-12-08): %d ticked item(s) of this "
        "session are bound to a lease that still holds unlanded commits, so the tick claimed a "
        "landing the records do not show. Track each landing again:" % len(rows)
    ]
    lines.extend(
        "  #%s: lease %s holds %d unlanded commit(s)\n"
        "    .claude/hooks/stop/worklist.py --add %s land lease %s again: #%s was ticked with %d unlanded commit(s)\n"
        "    .claude/hooks/stop/worklist.py --lease %s <new id> +60 worker:land:%s"
        % (
            row["item"],
            row["lease"],
            row["n"],
            me,
            row["lease"],
            row["item"],
            row["n"],
            me,
            row["lease"],
        )
        for row in rows
    )
    return "\n".join(lines)

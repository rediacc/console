"""Who wrote a landed commit, and `./run.sh worktree blame`: the writer a red goes back to.

WHY (operator ruling #c5ade565 (c), ASKED 2026-12-05): a bug found after a writer finished goes back to THAT writer, resumed with `SendMessage`, never to a fresh one. The mapping from a landed commit to its writer used to die with the lease record at gc, so a red read hours later named leases and commits and no agent. Two facts now carry it:

1. THE STAMP. At pick time the lander appends two trailers to each landed commit, `Lease: <lease id>` and `Writer-Agent: <agent id>` (or `lead`), after the `(cherry picked from commit <sha>)` line, so the trailer block stays one block `git interpret-trailers --parse` reads. `stamp_text` writes them; `worktree_land_run._stamp` puts the stamped message on the landed commit.
2. THE WRITER. `writer_of` reads it from the lease record (`<git-common-dir>/rediacc-worktrees/<id>.json`): its `agent` when the harness named one (a `WorktreeCreate` lease), else the sub-agent of the record's owner session whose transcript, written since the lease was cut, names the lease tree first (a writer that ran `./run.sh worktree lease` itself). No record, no readable transcript or no agent naming the tree reads `lead`, and each of those says why in a `note:` line.

`blame` walks the landed commits since the last green marker (`rediacc-land-green.json`, its `sha`) over the failing paths, a submodule's paths through the gitlink commits that moved it, and ranks the `Writer-Agent` ids by their commits. `--gate` takes the gate's contract paths from `scripts/ci-runner/gates.lock.json`, `--vm-leg` the globs of the proof-tiers area, phase or surface it names, `--ci-job` both: the contract paths of every gate the job runs and the globs of every area whose `ci_jobs` name it.
"""

from __future__ import annotations

import datetime
import importlib
import json
import pathlib
import re
import subprocess
import sys

from rediacc_ci import paths
from rediacc_ci.dev import git_bounded

LEASE_KEY = "Lease"
WRITER_KEY = "Writer-Agent"
LEAD = "lead"
# `worktree_lease.RECORD_DIR`, held equal by test_dev_land_blame.py.
RECORD_DIR = "rediacc-worktrees"
# `worktree_land_run.GREEN_MARKER`, held equal by test_dev_land_blame.py.
GREEN_MARKER = "rediacc-land-green.json"
GATES_REL = pathlib.PurePath("scripts", "ci-runner", "gates.lock.json")
PROOF_TIERS_REL = pathlib.PurePath(".ci", "config", "proof-tiers.json")
NO_WRITER = "unattributed"
KINDS = ("--paths", "--gate", "--vm-leg", "--ci-job")
BLAME_HELP = """\
Usage: ./run.sh worktree blame (--paths <p>... | --gate <id> | --vm-leg <id> | --ci-job <name>) [--since <sha>]

Name the writers of the landed commits behind a red: every commit since the
last green marker (<git-common-dir>/rediacc-land-green.json, or --since) that
touches the failing paths, a submodule's through the gitlink commits that moved
it, ranked by commit count per `Writer-Agent` trailer. --gate takes the gate's
contract paths from scripts/ci-runner/gates.lock.json; --vm-leg the globs of
the proof-tiers area leg, area, vm phase or surface it names; --ci-job the
contract paths of every gate the job runs and the globs of every area that
lists the job. Each writer line carries the SendMessage target that resumes
it. A commit with no `Writer-Agent` trailer (landed before the stamp, or by
hand) is listed as unattributed.
"""


class BlameError(RuntimeError):
    """A blame that cannot run, with the reason as its message."""


def git(cwd, *args, input_text=None):
    return git_bounded.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        input=input_text,
    )


def _why(done) -> str:
    err = git_bounded.stderr_text(done)
    return err.splitlines()[0] if err else "rc=%d" % done.returncode


def common_dir(cwd) -> pathlib.Path:
    """`git rev-parse --git-common-dir` of `cwd`, absolute. Raises BlameError naming git's refusal."""
    done = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if done.returncode != 0 or not done.stdout.strip():
        raise BlameError("git could not name the store of %s: %s" % (cwd, _why(done)))
    return pathlib.Path(done.stdout.strip())


# ---------------------------------------------------------------- the stamp


def stamp_text(cwd, body, lease_id, writer):
    """`(text, why)`: `body` with `Lease: <lease_id>` and `Writer-Agent: <writer>` as the last trailers, a stale pair replaced, or `("", why)` when git cannot write them. `--no-divider` keeps a `---` line of the body from being read as the start of a patch."""
    done = git(
        cwd,
        "interpret-trailers",
        "--no-divider",
        "--if-exists",
        "replace",
        "--if-missing",
        "add",
        "--trailer",
        "%s: %s" % (LEASE_KEY, lease_id),
        "--trailer",
        "%s: %s" % (WRITER_KEY, writer),
        input_text=body if body.endswith("\n") else body + "\n",
    )
    if done.returncode != 0:
        return "", "git interpret-trailers refused the message: %s" % _why(done)
    return done.stdout, ""


def trailers_of(cwd, body) -> dict:
    """`{key: last value}` of the message's trailer block, as `git interpret-trailers --parse` reads it. An unreadable block is {}."""
    done = git(cwd, "interpret-trailers", "--parse", "--no-divider", input_text=body)
    out = {}
    for line in done.stdout.splitlines() if done.returncode == 0 else ():
        key, sep, value = line.partition(":")
        if sep:
            out[key.strip()] = value.strip()
    return out


# ---------------------------------------------------------------- the writer of a lease


def lease_record(live, lease_id):
    """`(record, why)`: the lease record of `lease_id` in the store of `live`, or `(None, why)`."""
    try:
        path = common_dir(live) / RECORD_DIR / ("%s.json" % lease_id)
    except BlameError as exc:
        return None, str(exc)
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None, "no lease record at %s" % path
    except (OSError, ValueError) as exc:
        return None, "the lease record %s is unreadable (%s)" % (path, exc)
    if not isinstance(record, dict):
        return None, "the lease record %s is not a JSON object" % path
    return record, ""


def subagent_metas(root, owner):
    """`{agent id: meta}` of the owner session's sub-agents, from the Stop hook's roster reader. A seam: tests plant their own."""
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    roster = importlib.import_module("wl_roster")
    folder = roster.session_subagents_dir(str(root), owner)
    if folder is None:
        raise BlameError("the sub-agents of session %s cannot be located" % owner)
    return roster.load_metas(folder)


def _epoch(stamp):
    try:
        return datetime.datetime.fromisoformat(str(stamp)).timestamp()
    except ValueError:
        return None


def first_mention(jsonl, tree):
    """The epoch of the first transcript record naming the tree path `tree` as a whole path (not a longer lease id it prefixes), or None. A record with no readable timestamp counts at the last stamp read before it, else at the next stamp read after it, else at the transcript's modification time."""
    try:
        data = pathlib.Path(jsonl).read_bytes()
    except OSError:
        return None
    if tree.encode("utf-8") not in data:
        return None
    named = re.compile(re.escape(tree) + r"(?![\w-])")
    last = None
    undated = False
    for raw in data.decode("utf-8", errors="replace").splitlines():
        try:
            row = json.loads(raw)
        except ValueError:
            row = None
        when = _epoch(row.get("timestamp")) if isinstance(row, dict) else None
        if when is not None:
            if undated:
                return when
            last = when
        if not undated and named.search(raw):
            if last is not None:
                return last
            undated = True
    if not undated:
        return None
    try:
        return pathlib.Path(jsonl).stat().st_mtime
    except OSError:
        return None


def writer_of(live, lease_id, emit) -> str:
    """The agent id `Writer-Agent` names for the picks of `lease_id`, or `lead` with a `note:` line saying why no agent is named."""
    record, why = lease_record(live, lease_id)
    if record is None:
        emit("note: %s, so the picks of %s carry Writer-Agent: %s" % (why, lease_id, LEAD))
        return LEAD
    agent = str(record.get("agent") or "")
    if agent:
        return agent
    tree, owner = str(record.get("path") or ""), str(record.get("owner") or "")
    if not tree or not owner:
        emit(
            "note: the lease record of %s names no agent and no %s, so its picks carry Writer-Agent: %s"
            % (lease_id, "tree" if not tree else "owner session", LEAD)
        )
        return LEAD
    made = _epoch(record.get("created_at")) or 0.0
    try:
        metas = subagent_metas(common_dir(live).parent, owner)
    except (BlameError, ImportError, OSError, ValueError, RuntimeError) as exc:
        emit(
            "note: the transcripts of session %s cannot be read (%s), so the picks of %s carry Writer-Agent: %s"
            % (owner, exc, lease_id, LEAD)
        )
        return LEAD
    found = []
    for aid, meta in sorted((metas or {}).items()):
        jsonl = (meta or {}).get("jsonl")
        try:
            if not jsonl or pathlib.Path(jsonl).stat().st_mtime < made:
                continue
        except OSError:
            continue
        when = first_mention(jsonl, tree)
        if when is not None:
            found.append((when, aid))
    if not found:
        emit(
            "note: no sub-agent transcript of session %s written since %s names %s, so the picks of %s carry Writer-Agent: %s"
            % (owner, record.get("created_at") or "the cut", tree, lease_id, LEAD)
        )
        return LEAD
    found.sort()
    if len(found) > 1:
        emit(
            "note: %d sub-agents of session %s name %s; Writer-Agent is %s, the first to name it (also: %s)"
            % (len(found), owner, tree, found[0][1], ", ".join(a for _w, a in found[1:]))
        )
    return found[0][1]


# ---------------------------------------------------------------- the paths of a red


def expand_braces(glob):
    """`a/{b,c}/d` as `[a/b/d, a/c/d]`, nested and repeated braces too; git's glob magic has no braces."""
    match = re.search(r"\{([^{}]*)\}", glob)
    if not match:
        return [glob]
    out = []
    for part in match.group(1).split(","):
        out.extend(expand_braces(glob[: match.start()] + part + glob[match.end() :]))
    return out


def _load_json(path, what):
    try:
        return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise BlameError("%s %s is unreadable (%s)" % (what, path, exc)) from exc


def _gate_patterns(live, gate):
    """The contract paths of one gates.lock.json row: its `paths`, else the leaves that are files in the tree."""
    globs = [p for p in gate.get("paths") or [] if isinstance(p, str)]
    if globs:
        return globs
    return [
        leaf
        for leaf in gate.get("leaves") or []
        if isinstance(leaf, str) and (pathlib.Path(live) / leaf).is_file()
    ]


def _gate_rows(live):
    rows = _load_json(pathlib.Path(live) / GATES_REL, "the gate manifest")
    if not isinstance(rows, list):
        raise BlameError("the gate manifest %s is not a list" % GATES_REL)
    return [row for row in rows if isinstance(row, dict)]


def gate_paths(live, gate_id):
    for row in _gate_rows(live):
        if row.get("id") == gate_id:
            found = _gate_patterns(live, row)
            if not found:
                raise BlameError(
                    "gate %s declares no contract paths and no leaf file in %s"
                    % (gate_id, GATES_REL)
                )
            return found
    raise BlameError("no gate %s in %s" % (gate_id, GATES_REL))


def _vm(live):
    doc = _load_json(pathlib.Path(live) / PROOF_TIERS_REL, "the proof map")
    if not isinstance(doc, dict):
        raise BlameError("the proof map %s is not an object" % PROOF_TIERS_REL)
    surfaces = doc.get("surfaces") or {}
    vm = (doc.get("tiers") or {}).get("vm") or {}
    return surfaces, vm.get("phases") or {}, vm.get("areas") or {}


def vm_leg_paths(live, leg):
    """The globs behind a vm leg: the area whose `legs` hold that id, the area of that name, the vm phase of that name (its surfaces' globs) or the surface of that name, in that order."""
    surfaces, phases, areas = _vm(live)
    for area in areas.values():
        if any(isinstance(x, dict) and x.get("id") == leg for x in area.get("legs") or []):
            return list(area.get("globs") or [])
    if leg in areas:
        return list(areas[leg].get("globs") or [])
    if leg in phases:
        return [
            g
            for s in phases[leg].get("surfaces") or []
            for g in (surfaces.get(s) or {}).get("globs") or []
        ]
    if leg in surfaces:
        return list(surfaces[leg].get("globs") or [])
    raise BlameError(
        "no vm leg, area, phase or surface %s in %s (areas: %s)"
        % (leg, PROOF_TIERS_REL, ", ".join(sorted(areas)) or "none")
    )


def ci_job_paths(live, job):
    found = []
    for row in _gate_rows(live):
        if (row.get("ci") or {}).get("job") == job:
            found += [p for p in _gate_patterns(live, row) if p not in found]
    _surfaces, _phases, areas = _vm(live)
    for area in areas.values():
        if job in (area.get("ci_jobs") or []):
            found += [g for g in area.get("globs") or [] if g not in found]
    if not found:
        raise BlameError(
            "no gate in %s and no area in %s names CI job %s" % (GATES_REL, PROOF_TIERS_REL, job)
        )
    return found


# ---------------------------------------------------------------- the walk


def marker_sha(live) -> str:
    path = common_dir(live) / GREEN_MARKER
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise BlameError("no green marker at %s; name the base with --since <sha>" % path) from exc
    except (OSError, ValueError) as exc:
        raise BlameError(
            "the green marker %s is unreadable (%s); name the base with --since <sha>" % (path, exc)
        ) from exc
    sha = doc.get("sha") if isinstance(doc, dict) else None
    if not isinstance(sha, str) or not sha:
        raise BlameError(
            "the green marker %s names no commit; name the base with --since <sha>" % path
        )
    return sha


def submodules(live):
    done = git(live, "config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$")
    return sorted(line.split(None, 1)[1] for line in done.stdout.splitlines() if " " in line)


def _pathspecs(globs):
    return [":(glob)%s" % g for glob in globs for g in expand_braces(glob)]


def _log(cwd, rev_range, globs, after=None):
    """The commits of `rev_range` touching `globs`; `after` (a unix time) keeps only commits committed after it."""
    extra = ["--since=%d" % after] if after is not None else []
    done = git(cwd, "log", "--format=%H", *extra, rev_range, "--", *_pathspecs(globs))
    if done.returncode != 0:
        raise BlameError("git log %s in %s failed: %s" % (rev_range, cwd, _why(done)))
    return done.stdout.split()


def _hit(cwd, repo, sha):
    body = git(cwd, "log", "-1", "--format=%B", sha).stdout
    trailers = trailers_of(cwd, body)
    return {
        "sha": sha,
        "repo": repo,
        "subject": body.splitlines()[0] if body else "",
        "lease": trailers.get(LEASE_KEY, ""),
        "writer": trailers.get(WRITER_KEY, "") or NO_WRITER,
    }


def blame(live, globs, since):
    """Every commit in `since..HEAD` of `live` touching `globs`, a submodule glob through the gitlink moves of that range: `[{sha, repo, subject, lease, writer}]`, newest first per repository."""
    if git(live, "rev-parse", "-q", "--verify", "%s^{commit}" % since).returncode:
        raise BlameError("%s is no commit of %s" % (since, live))
    subs = submodules(live)
    mine = {key: [g[len(key) + 1 :] for g in globs if g.startswith(key + "/")] for key in subs}
    console = [g for g in globs if not any(g.startswith(key + "/") for key in subs)]
    shas = _log(live, "%s..HEAD" % since, console) if console else []
    stamp = git(live, "log", "-1", "--format=%ct", since).stdout.strip()
    marker_time = int(stamp) if stamp.isdigit() else None
    hits = [_hit(live, ".", sha) for sha in shas]
    for key, rel in mine.items():
        if not rel:
            continue
        sub = pathlib.Path(live) / key
        for sha in _log(live, "%s..HEAD" % since, [key]):
            new = git(live, "rev-parse", "-q", "--verify", "%s:%s" % (sha, key)).stdout.strip()
            old = git(live, "rev-parse", "-q", "--verify", "%s^:%s" % (sha, key)).stdout.strip()
            if not new:
                continue
            # A gitlink added in this commit has no earlier pointer to bound the span, so the submodule's history up to `new` is cut at the marker commit's time: only commits made since the marker are blamed.
            span = "%s..%s" % (old, new) if old else new
            after = None if old else marker_time
            hits += [_hit(sub, key, s) for s in _log(sub, span, rel, after)]
    return hits


def rank(hits):
    """`[(writer, [hits])]`, the writer with most commits first, `unattributed` last."""
    by: dict = {}
    for hit in hits:
        by.setdefault(hit["writer"], []).append(hit)
    return sorted(by.items(), key=lambda kv: (kv[0] == NO_WRITER, -len(kv[1]), kv[0]))


def render(hits, since, globs):
    lines = [
        "blame: %d commit(s) since %s over %d path pattern(s)" % (len(hits), since[:12], len(globs))
    ]
    for writer, mine in rank(hits):
        leases = sorted({h["lease"] for h in mine if h["lease"]})
        lines.append(
            "writer %s commits=%d leases=%s" % (writer, len(mine), ",".join(leases) or "none")
        )
        if writer == NO_WRITER:
            lines.append("  (no Writer-Agent trailer: landed before the stamp, or by hand)")
        elif writer != LEAD:
            lines.append("  resume: SendMessage to=%s" % writer)
        lines.extend(
            "  %s %s lease=%s %s" % (h["sha"][:12], h["repo"], h["lease"] or "-", h["subject"])
            for h in mine
        )
    return lines


def _parse(args):
    """`(kind, values, since)`, or BlameError naming what is wrong."""
    kind, values, since = "", [], ""
    i = 0
    while i < len(args):
        arg = args[i]
        if arg == "--since":
            if i + 1 >= len(args):
                raise BlameError("--since needs a commit")
            since = args[i + 1]
            i += 2
            continue
        if arg in KINDS:
            if kind:
                raise BlameError("one of %s, not two" % ", ".join(KINDS))
            kind = arg
            i += 1
            while i < len(args) and not args[i].startswith("--"):
                values.append(args[i])
                i += 1
            continue
        raise BlameError("unknown argument %s" % arg)
    if not kind:
        raise BlameError("name the red with one of %s" % ", ".join(KINDS))
    if not values:
        raise BlameError("%s needs a value" % kind)
    if kind != "--paths" and len(values) != 1:
        raise BlameError("%s takes one value, got %d" % (kind, len(values)))
    return kind, values, since


def resolve(live, kind, values):
    if kind == "--paths":
        return list(values)
    if kind == "--gate":
        return gate_paths(live, values[0])
    if kind == "--vm-leg":
        return vm_leg_paths(live, values[0])
    return ci_job_paths(live, values[0])


def run_blame(live, args, out=print):
    """The verb's body over the checkout `live`. Returns the exit code; every refusal is one `refused:` line."""
    try:
        kind, values, since = _parse(args)
        globs = resolve(live, kind, values)
        since = since or marker_sha(live)
        hits = blame(live, globs, since)
    except BlameError as exc:
        out("refused: %s" % exc)
        return 1
    for line in render(hits, since, globs):
        out(line)
    return 0


def cmd_blame(args):
    """`./run.sh worktree blame ...`, from the checkout the command runs in."""
    try:
        live = pathlib.Path(paths.repo_root())
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        sys.stdout.write("refused: %s\n" % exc)
        return 1

    def out(line):
        sys.stdout.write(line + "\n")

    rc = run_blame(live, args, out)
    sys.stdout.flush()
    return rc

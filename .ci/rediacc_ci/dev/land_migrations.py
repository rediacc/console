"""Land one private/account commit that adds drizzle migrations, renumbering a migration whose number HEAD already holds.

    PYTHONPATH=.ci python3 -m rediacc_ci.dev.land_migrations [--repo <account checkout>] [--records <dir>] [--bench-unapplied <tag>]... <sha>

PLAN-landing-all D3 (box MG1). Two lease writers working in parallel both take the next free migration number, so the second one to land collides with the first (2026-12-03: two writers both numbered 0188 and the lead renumbered one by hand, d47f3485). This module is the lander's step for such a pick: it applies the commit with `cherry-pick -n`, and when HEAD already holds a migration number the commit adds, it renames the migration to the next free number (max + 1), rewrites its journal entry (`tag`, `idx`, `when`), rewrites the old tag, a `migration NNNN` mention of the old number and an old `NNNN_snapshot` name in the lines the commit itself adds to its own paths, renames a `migration-NNNN-<slug>.test.ts` (and an added `drizzle/meta/NNNN_snapshot.json`), checks the journal oracle in process, and commits with the lease commit's message (each hard-wrapped prose paragraph after the subject reflowed by the prose gate's own `reflow_markdown`: joined, then wrapped only past the prose rules' `max_line_length`, list items and other structure left as they are, so the main tree's prose hook accepts it; subject and trailers kept), author and a `(cherry picked from commit <sha>)` line, so the result reads as `cherry-pick -x` would. A free number is left as it is.

THE JOURNAL. `drizzle/meta/_journal.json` is rebuilt as HEAD's entries, less those the commit removes (present in its parent's journal, absent from its own), plus the entries the commit adds (those absent from its parent); an added entry the commit itself shows as a rename of a removed one (the same `when` in the parent's and the commit's journal, or git's rename detection pairing the two `.sql` files in the commit) keeps HEAD's `when` for it, never a match by `idx` alone (an unrelated migration added at a removed entry's position is a new migration), and a number only a removed migration held is free, so a rename in place is never renumbered. Every entry then gets `idx` at its position, HEAD's `when` values stay untouched and a brought entry's `when` is raised above every `when` HEAD's journal held, a removed entry's included (a database that applied it compares against it), so the journal never needs a textual merge; a journal conflict from the pick is resolved that way. A conflict on any other path stops with the pick applied and uncommitted, the journal and the renumbering staged, the paths named, and the exact commit command printed: `cherry-pick -n` leaves no CHERRY_PICK_HEAD, so `git cherry-pick --continue` cannot finish it.

THE ORACLE. The same rules as private/account/tests/integration/migration-journal.test.ts, plus one it lacks: every `when` is distinct (a pick below the newest number keeps HEAD's applied `when` values, so number order and `when` order may differ), `idx` equals position, the tags equal the `.sql` files, and no two files share a number prefix. HEAD is checked before anything is touched, the result before the commit.

BENCH. A tag bench may have applied is never renumbered: bench applies migrations from whatever account checkout deployed it, so each `bench-*.json` record under `--records` (default `.ci/cache/live-deploys` of the console checkout) is read, and a renamed tag whose `.sql` file is present at the record's `submodules["private/account"].checkout` stops the landing. A records directory that does not exist, and a record that cannot be read (bad JSON, no account checkout, a commit this repository lacks), stop it too, since the bench state is then unknown. `--bench-unapplied <tag>` is the lead's typed decision that bench has not applied that tag: the renumber goes on and the commit carries `Bench-Unapplied: <tag>`. `remote_tags` (any iterable, read once; the `wrangler d1 migrations list --remote` reading) may be passed by a caller holding the credentials; a tag listed there stops the same way.

Exit codes: 0 landed (one line per renumber), 1 stopped (the reason on stderr), 2 usage.
"""

from __future__ import annotations

import argparse
import dataclasses
import difflib
import json
import os
import pathlib
import re
import shlex
import sys
import tempfile
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.dev import git_bounded
from rediacc_ci.quality import prose_style

if TYPE_CHECKING:
    from collections.abc import Iterable

JOURNAL = "drizzle/meta/_journal.json"
MIGRATION_RE = re.compile(r"^drizzle/(\d{4})_([^/]+)\.sql$")
SNAPSHOT = "drizzle/meta/%s_snapshot.json"
TEST_RE = re.compile(r"^(tests/(?:.*/)?)migration-(\d{4})-([^/]+\.test\.ts)$")
REWRITE_ROOTS = ("tests/", "scripts/")
RECORD_GLOB = "bench-*.json"
ACCOUNT = "private/account"
TRAILER_RE = re.compile(r"^[A-Za-z][A-Za-z0-9-]*: \S")


class MigrationStopError(Exception):
    """The landing cannot go on by itself; the message says why and what state the repository is in."""


@dataclasses.dataclass
class Landed:
    sha: str
    renames: list[tuple[str, str]]
    bench_unapplied: list[str]


def _git(repo, *args, check=True, env=None):
    done = git_bounded.run(
        ["git", *args],
        timeout=git_bounded.bound_for(args),
        cwd=str(repo),
        capture_output=True,
        text=True,
        env=env,
    )
    if done.timed_out:
        raise MigrationStopError(git_bounded.stderr_text(done))
    if check and done.returncode != 0:
        raise MigrationStopError(
            "git %s exited %d: %s" % (" ".join(args), done.returncode, done.stderr.strip())
        )
    return done


def _number(tag: str) -> int:
    return int(tag[:4])


def _tag(number: int, slug: str) -> str:
    return "%04d_%s" % (number, slug)


def _journal_at(repo, rev: str) -> dict:
    done = _git(repo, "show", "%s:%s" % (rev, JOURNAL), check=False)
    if done.returncode != 0:
        return {"version": "7", "dialect": "sqlite", "entries": []}
    try:
        return json.loads(done.stdout)
    except ValueError as exc:
        raise MigrationStopError("%s at %s is not JSON: %s" % (JOURNAL, rev, exc)) from exc


def problems(entries: list[dict], files: Iterable[str]) -> list[str]:
    """The oracle's findings for journal `entries` against the `.sql` tags `files`; empty when it holds."""
    found = []
    for i, entry in enumerate(entries):
        if entry.get("idx") != i:
            found.append(
                "entry %s has idx %r, not its position %d" % (entry.get("tag"), entry.get("idx"), i)
            )
        if entry.get("when", 0) in [e.get("when", 0) for e in entries[:i]]:
            found.append("entry %s repeats the `when` of an earlier entry" % entry.get("tag"))
    listed = [str(e.get("tag")) for e in entries]
    if listed != sorted(listed):
        found.append("entries are not in migration number order: %s" % ", ".join(listed))
    tags = sorted(listed)
    files = sorted(files)
    if tags != files:
        missing = sorted(set(tags) - set(files))
        extra = sorted(set(files) - set(tags))
        found.append(
            "tags do not match the .sql files: no file for %s, no entry for %s" % (missing, extra)
        )
    by_number: dict[str, list[str]] = {}
    for name in files:
        by_number.setdefault(name[:4], []).append(name)
    for number, names in sorted(by_number.items()):
        if len(names) > 1:
            found.append("migration number %s is shared by %s" % (number, ", ".join(names)))
    return found


def oracle_problems(drizzle_dir) -> list[str]:
    """The oracle over a drizzle directory on disk."""
    drizzle_dir = pathlib.Path(drizzle_dir)
    entries = json.loads((drizzle_dir / "meta" / "_journal.json").read_text())["entries"]
    return problems(entries, [p.stem for p in drizzle_dir.glob("*.sql")])


def _head_tags(repo) -> list[str]:
    names = _git(repo, "ls-tree", "--name-only", "HEAD", "drizzle/").stdout.splitlines()
    return [pathlib.PurePosixPath(n).stem for n in names if MIGRATION_RE.match(n)]


def _changed(repo, sha: str) -> list[tuple[str, str]]:
    """(status, path) for each path the commit changes against its first parent."""
    out = _git(
        repo, "diff-tree", "--no-commit-id", "-r", "--name-status", "--no-renames", sha
    ).stdout
    rows = []
    for line in out.splitlines():
        status, _, path = line.partition("\t")
        rows.append((status[:1], path))
    return rows


def _plan(
    head_tags: list[str], added: list[str], renumber: bool, removed: Iterable[str] = ()
) -> list[tuple[str, str]]:
    """The renames for the tags `added`; a number only the commit's `removed` tags hold is free (1b128a95 renamed 0232_drop_stripe_columns to 0232_stripe_data_cleanup, and 0232 read as taken)."""
    gone = set(removed)
    used = {_number(t) for t in head_tags if t not in gone}
    renames = []
    for tag in sorted(added):
        if tag in head_tags:
            continue
        number = _number(tag)
        if renumber and number in used:
            new = _tag(max(used) + 1, tag[5:])
            renames.append((tag, new))
            number = _number(new)
        used.add(number)
    return renames


def _record_checkouts(records_dir) -> list[tuple[str, str]]:
    records_dir = pathlib.Path(records_dir)
    if not records_dir.is_dir():
        raise MigrationStopError(
            "the bench records directory %s does not exist, so bench's applied migrations are unknown; "
            "pass --records <dir> naming it, or rerun with --bench-unapplied <tag> once bench is known not to hold the tag"
            % records_dir
        )
    found = []
    for path in sorted(records_dir.glob(RECORD_GLOB)):
        try:
            checkout = json.loads(path.read_text())["submodules"][ACCOUNT]["checkout"]
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise MigrationStopError(
                "bench record %s is unreadable (%s: %s), so bench's applied migrations are unknown; "
                "rerun with --bench-unapplied <tag> once bench is known not to hold it"
                % (path.name, type(exc).__name__, exc)
            ) from exc
        if not isinstance(checkout, str) or not checkout:
            raise MigrationStopError("bench record %s names no %s checkout" % (path.name, ACCOUNT))
        found.append((path.name, checkout))
    return found


def _bench_check(repo, renames, records_dir, bench_unapplied, remote_tags) -> list[str]:
    allowed = set(bench_unapplied)
    old_tags = [old for old, _new in renames]
    waived = [t for t in old_tags if t in allowed]
    pending = [t for t in old_tags if t not in allowed]
    if not pending:
        return waived
    remote = None if remote_tags is None else set(remote_tags)
    for tag in pending:
        if remote is not None and tag in remote:
            raise MigrationStopError(
                "%s is applied on bench (wrangler d1 migrations list --remote); it is never renumbered"
                % tag
            )
    for name, checkout in _record_checkouts(records_dir):
        if _git(repo, "cat-file", "-e", "%s^{commit}" % checkout, check=False).returncode != 0:
            raise MigrationStopError(
                "bench record %s names account checkout %s, which this repository does not hold, "
                "so bench's applied migrations are unknown" % (name, checkout)
            )
        for tag in pending:
            if (
                _git(
                    repo, "cat-file", "-e", "%s:drizzle/%s.sql" % (checkout, tag), check=False
                ).returncode
                == 0
            ):
                raise MigrationStopError(
                    "%s is in bench record %s's account checkout %s, so bench may have applied it; it is never "
                    "renumbered (--bench-unapplied %s once bench is known not to hold it)"
                    % (tag, name, checkout[:12], tag)
                )
    return waived


def _unwrap(body: str) -> str:
    """`body` with each hard-wrapped prose paragraph after the subject reflowed by the prose gate's own `reflow_markdown`: joined, then wrapped only past the prose rules' `max_line_length`, list items and other structure left as they are; the subject and every trailer line kept as they are.

    A lease commit's body may be hard-wrapped narrow, which the main tree's prose hook refuses as R19 once the landing message carries it (2026-12-20, land of 1b128a95); the reflow is the prose gate's own `reflow_markdown`, so the hook and this step agree on what a paragraph is."""
    width = prose_style.load_rules_file(paths.repo_root())[0]["max_line_length"]
    blocks = body.split("\n\n")
    out = blocks[:1]
    for block in blocks[1:]:
        lines = block.split("\n")
        cut = len(lines)
        while cut and TRAILER_RE.match(lines[cut - 1]):
            cut -= 1
        prose = "\n".join(lines[:cut])
        kept = [prose_style.reflow_markdown(prose, width)] if prose else []
        out.append("\n".join(kept + lines[cut:]))
    return "\n\n".join(out)


def _message(repo, sha: str, renames, waived) -> str:
    body = _unwrap(_git(repo, "log", "-1", "--format=%B", sha).stdout.rstrip("\n"))
    lines = ["Migration-Renumbered: %s -> %s" % pair for pair in renames]
    lines += ["Bench-Unapplied: %s" % tag for tag in waived]
    lines.append("(cherry picked from commit %s)" % sha)
    last = body.split("\n\n")[-1].splitlines() if body else []
    in_trailers = bool(last) and all(TRAILER_RE.match(line) for line in last)
    return body + ("\n" if in_trailers else "\n\n") + "\n".join(lines) + "\n"


def _author_env(repo, sha: str) -> dict:
    name, email, date = (
        _git(repo, "log", "-1", "--format=%an%x00%ae%x00%ad", "--date=raw", sha)
        .stdout.rstrip("\n")
        .split("\x00")
    )
    env = dict(os.environ)
    env.update(GIT_AUTHOR_NAME=name, GIT_AUTHOR_EMAIL=email, GIT_AUTHOR_DATE=date)
    return env


def _sql_renames(repo, sha: str) -> dict[str, str]:
    """New tag -> old tag for each `drizzle/<tag>.sql` pair git's rename detection finds in commit `sha` against its first parent."""
    out = _git(repo, "diff-tree", "--no-commit-id", "-r", "--name-status", "-M", sha).stdout
    pairs = {}
    for line in out.splitlines():
        status, *names = line.split("\t")
        if status.startswith("R") and len(names) == 2:
            old, new = (MIGRATION_RE.match(n) for n in names)
            if old and new:
                pairs[new.group(1) + "_" + new.group(2)] = old.group(1) + "_" + old.group(2)
    return pairs


def _rebuild_journal(repo, sha: str, renames) -> None:
    rename = dict(renames)
    sql_renames = _sql_renames(repo, sha)
    journal = _journal_at(repo, "HEAD")
    # Every `when` HEAD's journal holds, a removed entry's included, is applied history somewhere: a brought entry goes above all of them.
    head_newest = max((int(e.get("when", 0)) for e in journal["entries"]), default=0)
    parent = _journal_at(repo, "%s^" % sha)["entries"]
    picked_entries = _journal_at(repo, sha)["entries"]
    before = {e.get("tag") for e in parent}
    after = {e.get("tag") for e in picked_entries}
    # An entry the commit's parent holds and the commit does not is one the commit removed or renamed (1b128a95 changed tag 0232_drop_stripe_columns to 0232_stripe_data_cleanup in place), so it leaves HEAD's journal too.
    removed = {e.get("tag"): e for e in parent if e.get("tag") not in after}
    head_removed = {e.get("tag"): e for e in journal["entries"] if e.get("tag") in removed}
    entries = [e for e in journal["entries"] if e.get("tag") not in removed]
    brought = []
    for picked in picked_entries:
        if picked.get("tag") in before or any(e.get("tag") == picked.get("tag") for e in entries):
            continue
        entry = dict(picked, tag=rename.get(picked.get("tag"), picked.get("tag")))
        replaced = _replaced(picked, removed, head_removed, sql_renames)
        if replaced is None:
            brought.append(entry)
        else:
            # A replacement keeps the slot HEAD gave the entry it replaces: the same `when`, so drizzle's applied history reads it as the commit meant.
            entry["when"] = replaced["when"]
            entries.append(entry)
    # Migration-number order, the order drizzle applies them in: a free number below HEAD's newest lands in its place.
    ordered = sorted([*entries, *brought], key=lambda e: str(e.get("tag")))
    # HEAD's `when` values are applied history (drizzle runs an entry whose `when` is above the newest applied one), so they stay as they are; a brought entry goes above every `when` seen so far.
    newest = head_newest
    for i, entry in enumerate(ordered):
        entry["idx"] = i
        if any(entry is b for b in brought):
            entry["when"] = newest = max(int(entry.get("when", 0)), newest + 1)
    entries = ordered
    journal["entries"] = entries
    (pathlib.Path(repo) / JOURNAL).write_text(json.dumps(journal, indent=2) + "\n")
    _git(repo, "add", "--", JOURNAL)


def _replaced(picked: dict, removed: dict, head_removed: dict, sql_renames: dict) -> dict | None:
    """HEAD's entry that `picked` renames, taken out of `head_removed`, or None for a plain addition.

    Only the commit's own evidence of a rename counts: a removed entry of the parent journal with the same `when` as `picked` in the commit's journal, or the removed tag git's rename detection pairs with `picked`'s `.sql` file (`sql_renames`). A match by `idx` alone is not one (188210d2.1): an unrelated migration added at a removed entry's position would take that entry's applied `when`, and drizzle, which runs an entry only when its `when` is above the newest applied one, would skip it."""
    for tag, gone in removed.items():
        if tag in head_removed and gone.get("when") == picked.get("when"):
            return head_removed.pop(tag)
    old = sql_renames.get(picked.get("tag"))
    if old in removed and old in head_removed:
        return head_removed.pop(old)
    return None


def _added_lines(repo, sha: str, path: str) -> set[str]:
    """The text (line ending stripped) of each line commit `sha` adds to `path`."""
    diff = _git(repo, "diff", "-U0", "--no-color", "%s^" % sha, sha, "--", path, check=False).stdout
    added: set[str] = set()
    in_hunk = False
    for line in diff.splitlines():
        if line.startswith("@@"):
            in_hunk = True
        elif in_hunk and line.startswith("+"):
            added.add(line[1:].rstrip("\r\n"))
    return added


def _brought_indexes(repo, path: str, lines) -> set[int]:
    """Indexes of `lines` (the worktree text of `path` after the pick) that HEAD's copy of the file does not hold at that place: the lines the pick brought, so an identical line HEAD already had keeps its number."""
    shown = _git(repo, "show", "HEAD:%s" % path, check=False)
    head = shown.stdout.splitlines(keepends=True) if shown.returncode == 0 else []
    brought: set[int] = set()
    for tag, _i1, _i2, j1, j2 in difflib.SequenceMatcher(
        None, head, lines, autojunk=False
    ).get_opcodes():
        if tag != "equal":
            brought.update(range(j1, j2))
    return brought


def _rewrite_line(line: str, renames, snapshots) -> str:
    for old, new in renames:
        line = line.replace(old, new)
        # A bare number names the migration only beside the word (`migration 0198`, `migration-0198`, `migrations 0198`, `migration_0198`).
        line = re.sub(
            r"(?i)\b(migrations?[ _-]?)%s\b" % re.escape(old[:4]), r"\g<1>%s" % new[:4], line
        )
        if old[:4] in snapshots:
            line = line.replace("%s_snapshot" % old[:4], "%s_snapshot" % new[:4])
    return line


def _apply_renames(repo, sha: str, changed, renames, unmerged=()) -> None:
    """Move the renumbered files, then rewrite the old numbers in the lines the commit itself added to each of its own paths (the journal is rebuilt, not rewritten).

    Only the commit's added lines change: a line the base or HEAD brought may name HEAD's own migration of the same number. An unmerged path is rewritten but left unstaged for the lead's resolve."""
    repo = pathlib.Path(repo)
    added = [p for s, p in changed if s == "A"]
    touched = [(p, p) for s, p in changed if s in "AM" and p != JOURNAL]
    snapshots = set()
    for old, new in renames:
        moves = [("drizzle/%s.sql" % old, "drizzle/%s.sql" % new)]
        if SNAPSHOT % old[:4] in added:
            moves.append((SNAPSHOT % old[:4], SNAPSHOT % new[:4]))
            snapshots.add(old[:4])
        for path in added:
            match = TEST_RE.match(path)
            if match and match.group(2) == old[:4]:
                moves.append(
                    (path, "%smigration-%s-%s" % (match.group(1), new[:4], match.group(3)))
                )
        for src, dst in moves:
            _git(repo, "mv", "--", src, dst)
            touched = [(orig, dst if now == src else now) for orig, now in touched]
    for orig, path in touched:
        if not (repo / path).is_file():
            continue
        try:
            text = (repo / path).read_text()
        except UnicodeDecodeError:
            continue
        mine = _added_lines(repo, sha, orig)
        lines = text.splitlines(keepends=True)
        brought = _brought_indexes(repo, orig, lines)
        out = []
        for index, line in enumerate(lines):
            body = line.rstrip("\r\n")
            if index in brought and body in mine:
                out.append(_rewrite_line(body, renames, snapshots) + line[len(body) :])
            else:
                out.append(line)
        new_text = "".join(out)
        if new_text != text:
            (repo / path).write_text(new_text)
            if path not in unmerged:
                _git(repo, "add", "--", path)


def _commit_command(repo, sha: str, renames, waived, unmerged) -> str:
    """The message of the landing commit written under the git dir, and the exact commands that finish the pick by hand: `cherry-pick -n` leaves no CHERRY_PICK_HEAD, so `git cherry-pick --continue` cannot."""
    rel = _git(repo, "rev-parse", "--git-path", "LAND_MIGRATION_MSG").stdout.strip()
    msg = pathlib.Path(repo) / rel
    msg.write_text(_message(repo, sha, renames, waived))
    env = _author_env(repo, sha)
    author = " ".join(
        "%s=%s" % (k, shlex.quote(env[k]))
        for k in ("GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_AUTHOR_DATE")
    )
    where = shlex.quote(str(repo))
    add = (
        "git -C %s add -- %s && " % (where, " ".join(shlex.quote(p) for p in unmerged))
        if unmerged
        else ""
    )
    return "%s%s git -C %s commit -F %s" % (add, author, where, shlex.quote(str(msg)))


def land_pick(
    repo,
    sha: str,
    *,
    records_dir,
    bench_unapplied: Iterable[str] = (),
    remote_tags: Iterable[str] | None = None,
    renumber: bool = True,
) -> Landed:
    """Pick `sha` onto HEAD of the account checkout `repo` as one commit, renumbering colliding migrations.

    Raises MigrationStopError before touching the tree for a dirty index, a broken HEAD journal or a bench refusal; after `cherry-pick -n` only for a conflict outside the journal or a failed oracle, with the pick applied and uncommitted and no CHERRY_PICK_HEAD: the message carries the exact commit command (the lease commit's author and the `(cherry picked from commit <sha>)` line, in a message file under the git dir).
    `renumber=False` is the control: a colliding number then fails the oracle."""
    repo = pathlib.Path(repo)
    sha = _git(repo, "rev-parse", "--verify", "%s^{commit}" % sha).stdout.strip()
    if _git(
        repo, "--no-optional-locks", "status", "--porcelain", "--untracked-files=no"
    ).stdout.strip():
        raise MigrationStopError(
            "the account checkout %s is not clean; commit or set aside its changes first" % repo
        )
    head_tags = _head_tags(repo)
    found = problems(_journal_at(repo, "HEAD")["entries"], head_tags)
    if found:
        raise MigrationStopError("HEAD's migrations fail the journal oracle: %s" % "; ".join(found))
    changed = _changed(repo, sha)
    added = [
        m.group(1) + "_" + m.group(2)
        for s, p in changed
        if s == "A"
        for m in [MIGRATION_RE.match(p)]
        if m
    ]
    removed = [
        m.group(1) + "_" + m.group(2)
        for s, p in changed
        if s == "D"
        for m in [MIGRATION_RE.match(p)]
        if m
    ]
    renames = _plan(head_tags, added, renumber, removed)
    waived = _bench_check(repo, renames, records_dir, list(bench_unapplied), remote_tags)

    done = _git(repo, "cherry-pick", "-n", sha, check=False)
    unmerged = _git(repo, "diff", "--name-only", "--diff-filter=U").stdout.split()
    others = [p for p in unmerged if p != JOURNAL]
    if done.returncode != 0 and not unmerged:
        raise MigrationStopError(
            "git cherry-pick -n %s exited %d: %s" % (sha[:12], done.returncode, done.stderr.strip())
        )
    _rebuild_journal(repo, sha, renames)
    _apply_renames(repo, sha, changed, renames, others)
    if others:
        raise MigrationStopError(
            "the pick of %s conflicts outside the journal: %s. The journal and the renumbering are applied and "
            "staged; the pick ran as `cherry-pick -n`, so there is no CHERRY_PICK_HEAD and `git cherry-pick "
            "--continue` refuses. Resolve those paths, then finish it with: %s"
            % (sha[:12], ", ".join(others), _commit_command(repo, sha, renames, waived, others))
        )
    found = oracle_problems(repo / "drizzle")
    if found:
        raise MigrationStopError(
            "the landed migrations fail the journal oracle: %s. The pick ran as `cherry-pick -n`, so there is no "
            "CHERRY_PICK_HEAD; fix the journal, `git add` it, then finish with: %s"
            % ("; ".join(found), _commit_command(repo, sha, renames, waived, []))
        )

    with tempfile.NamedTemporaryFile("w", suffix=".msg", delete=False) as handle:
        handle.write(_message(repo, sha, renames, waived))
    try:
        _git(repo, "commit", "-q", "-F", handle.name, env=_author_env(repo, sha))
    finally:
        os.unlink(handle.name)
    return Landed(_git(repo, "rev-parse", "HEAD").stdout.strip(), renames, waived)


def _default_records() -> pathlib.Path:
    return paths.from_root(".ci", "cache", "live-deploys")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="land_migrations", description=__doc__.split("\n\n")[0])
    parser.add_argument("sha")
    parser.add_argument(
        "--repo",
        default=None,
        help="the account checkout (default: private/account of this checkout)",
    )
    parser.add_argument(
        "--records", default=None, help="the bench deploy records (default: .ci/cache/live-deploys)"
    )
    parser.add_argument("--bench-unapplied", action="append", default=[], metavar="TAG")
    args = parser.parse_args(argv)
    if args.repo is None:
        args.repo = str(paths.from_root(ACCOUNT))
    records = args.records if args.records is not None else _default_records()
    try:
        landed = land_pick(
            args.repo, args.sha, records_dir=records, bench_unapplied=args.bench_unapplied
        )
    except MigrationStopError as exc:
        print("stop: %s" % exc, file=sys.stderr)
        return 1
    for old, new in landed.renames:
        print("renumbered %s -> %s" % (old, new))
    for tag in landed.bench_unapplied:
        print("bench-unapplied %s (recorded in the commit)" % tag)
    print("landed %s as %s" % (args.sha, landed.sha))
    return 0


if __name__ == "__main__":
    sys.exit(main())

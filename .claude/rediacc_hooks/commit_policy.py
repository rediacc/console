"""The commit policy, as one module both enforcement layers read (the commit-policy plan in agent/plans, sections 2, 4 and 5).

WHAT IT DECIDES. Four rules, each stated once here and enforced twice:

  * ONE BRANCH. Each repository (the console and every submodule under `private/`) holds at most one live non-`main` local branch, named `MMDD-N`, and a submodule's branch carries the console's name. `branch_creations` finds every spelling of creating a branch in a Bash command; `live_branches` and `next_branch_name` answer whether that creation is allowed. A landing record (`landing_record`) binds the open PR's branch to a second, landing tree, and each tree then holds one live branch of its own (`tree_role`, `misplaced_branch`).
  * `[hotfix]` ON `main` ONLY. A commit on `main` must carry the tag at the end of its subject, a `Hotfix-Evidence:` trailer and at most `hotfix_max_files` paths (`hotfix_ok`). Off `main` the tag is refused, so the audit stays clean.
  * `[no-review]` ONLY ON WRITING. Every path must match `no_review_eligible` and none `no_review_denied` (`no_review_eligible`). The tag never rides a `[hotfix]` (operator ruling 1, 2026-09-25: hotfixes are always reviewed).
  * NO CI SKIP TOKENS in a commit an agent writes (`skip_tokens`). A skipped workflow leaves the required `CI Complete` check at "Expected" forever.

WHO READS IT. The pre-bash guards `block_second_branch`, `block_commit_on_main`, `block_ci_skip_token`, `block_no_review_ineligible` and `block_nonstandard_branch_name`, which import it as `rediacc_hooks.commit_policy`; and the git-level hooks under `.claude/rediacc_hooks/git/`, which load it BY FILE because git runs them with no package context. That second reader is why this module is stdlib-only and why the one import of `shellscan` sits inside the functions that parse a Bash command: a git hook never parses one, so it never pays for (or depends on) the lexer.

WHY `branch_creations` IS BUILT ON THE LEXER. F1 of the plan: `block_nonstandard_branch_name` refused a read-only `grep -n -e "checkout -b" -e "git branch [a-z0-9]"` because its quote-blind regexes read the quoted pattern as a branch being created. `shellscan._analyse` walks what bash would RUN, so a quoted pattern is an argument of `grep` and never a `git` invocation, while a `sh -c '...'` payload and an `eval` are still walked.

THE CONFIG IS `.ci/config/commit-policy.json`. `load_config` falls back to `DEFAULTS` per key when the file is missing or unreadable, so a broken config never crashes a guard into letting everything through; the defaults are the file's own values, and `test-block_commit_on_main.py` asserts the two agree.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import typing

ZERO_OID = "0" * 40

# The one override for the GIT-LEVEL hooks (operator ruling 2, 2026-09-25). The pre-bash guards never honour it, and `block_git_hook_bypass` refuses an agent command that sets it.
OVERRIDE_ENV = "COMMIT_POLICY_OK"

CONFIG_REL = (".ci", "config", "commit-policy.json")

DEFAULTS: dict[str, typing.Any] = {
    "no_review_eligible": ["agent/**", "docs/**", "**/*.md"],
    "no_review_denied": [".claude/**", "CLAUDE.md", "**/CLAUDE.md"],
    "hotfix_max_files": 5,
    "skip_tokens": [
        "[skip ci]",
        "[ci skip]",
        "[no ci]",
        "[skip actions]",
        "[actions skip]",
        "[no-ci]",
    ],
    "branch_shape": "^[0-9]{4}-[0-9]+$",
}

# The one live branch's name shape. `main` never matches it, which is what keeps every "the live branch only" exception (a lease, the fast-forward fallback) off `main` by construction.
BRANCH_SHAPE = re.compile(DEFAULTS["branch_shape"])

# `skip-checks: true` is GitHub's trailer form of the same skip, matched on a line of its own.
SKIP_TRAILER = re.compile(r"(?im)^[ \t]*skip-checks[ \t]*:[ \t]*true[ \t]*$")

# A tag is a bracketed word in the SUBJECT line. Spaces are not allowed inside, so `[skip ci]` is never read as a tag; it is `skip_tokens`' business.
TAG = re.compile(r"\[([A-Za-z][A-Za-z0-9-]*)\]")

HOTFIX_EVIDENCE = re.compile(r"(?im)^[ \t]*Hotfix-Evidence[ \t]*:[ \t]*(\S.*?)[ \t]*$")
# A red main run: a bare run id, or an Actions run URL.
EVIDENCE_RUN = re.compile(
    r"^(?:[0-9]{6,}|https://github\.com/[^/\s]+/[^/\s]+/actions/runs/[0-9]+\S*)$"
)
# The operator called it a hotfix in this task, at this UTC minute.
EVIDENCE_ASKED = re.compile(r"^ASKED:[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z?$")


class Creation(typing.NamedTuple):
    """One branch a command would create.

    `kind` is how: checkout-b, switch-c, branch, copy, rename, worktree, push, gh-pr-create or gh-api-ref. `repo_root` is the repository it lands in ("" when the directory does not resolve to one).
    """

    repo_root: str
    name: str
    kind: str


class GhUnavailableError(RuntimeError):
    """`gh` could not answer, so liveness is unknown. A creation judged on an unknown answer is refused."""


# --------------------------------------------------------------------------- config ---------------------------------------------------------------------------


def config_path(root: str | os.PathLike | None = None) -> pathlib.Path:
    base = pathlib.Path(root) if root else pathlib.Path(__file__).resolve().parents[2]
    return base.joinpath(*CONFIG_REL)


def load_config(root: str | os.PathLike | None = None) -> dict[str, typing.Any]:
    """The config's `value`s by key, each falling back to `DEFAULTS` on its own."""
    out = dict(DEFAULTS)
    try:
        doc = json.loads(config_path(root).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return out
    if not isinstance(doc, dict):
        return out
    for key, default in DEFAULTS.items():
        entry = doc.get(key)
        value = entry.get("value") if isinstance(entry, dict) else None
        if isinstance(value, type(default)):
            out[key] = value
    return out


# --------------------------------------------------------------------------- git, as a command substitution ---------------------------------------------------------------------------


# The variables that pin git to ONE repository. Git exports them to every hook it runs (a submodule's `reference-transaction` sees the submodule's `GIT_DIR`), so a hook asking about ANOTHER repository -- the superproject's branch -- has to drop them, or git answers about the submodule again.
REPO_ENV = (
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_COMMON_DIR",
    "GIT_PREFIX",
    "GIT_NAMESPACE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
)


def git(
    args: list[str], cwd: str | None = None, foreign: bool = False, lazy: bool = False
) -> str | None:
    """`git <args>` stdout with trailing newlines removed, or None on a non-zero exit or a missing git.

    `foreign=True` runs it with `REPO_ENV` removed, for a question about a repository other than the one git is running a hook in.
    `lazy=True` lets git fetch a blob this partial clone lacks, for a read of a historical file's CONTENT (`show <rev>:<path>`, `cat-file -e <rev>:<path>`): the hook runners set GIT_NO_LAZY_FETCH=1 for every child (#1198cd5a), under which such a read answers "no such file".
    """
    env = {k: v for k, v in os.environ.items() if k not in REPO_ENV} if foreign else None
    if lazy:
        env = dict(os.environ if env is None else env, GIT_NO_LAZY_FETCH="0")
    try:
        proc = subprocess.run(
            ["git", *args], cwd=cwd or None, capture_output=True, check=False, timeout=30, env=env
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if proc.returncode != 0:
        return None
    return proc.stdout.decode("utf-8", "surrogateescape").rstrip("\n")


def toplevel(directory: str) -> str:
    """The repository `directory` sits in, "" when none."""
    if not directory or not os.path.isdir(directory):
        return ""
    return git(["rev-parse", "--show-toplevel"], cwd=directory) or ""


def current_branch(repo_root: str, foreign: bool = False) -> str:
    """The checked-out branch, "" when detached or unresolvable."""
    return git(["symbolic-ref", "--short", "-q", "HEAD"], cwd=repo_root, foreign=foreign) or ""


def local_branches(repo_root: str) -> list[str]:
    out = git(["for-each-ref", "--format=%(refname:short)", "refs/heads/"], cwd=repo_root)
    return [b for b in (out or "").split("\n") if b]


def is_inside(path: str, root: str) -> bool:
    """Whether `path` is `root` or below it, both resolved."""
    if not path or not root:
        return False
    real, base = os.path.realpath(path), os.path.realpath(root)
    return real == base or real.startswith(base + os.sep)


def superproject(repo_root: str) -> str:
    """The superproject's toplevel when `repo_root` is a submodule, else ""."""
    return git(["rev-parse", "--show-superproject-working-tree"], cwd=repo_root) or ""


# --------------------------------------------------------------------------- lease trees ---------------------------------------------------------------------------
#
# THE LEASE BOUNDARY (agent/plans/PLAN-worktree-lease.md, Design 6). `block_lease_boundary` and `git/githooks.py` share these helpers, so both layers agree on what a lease is and what it may commit.

LEASE_HOLDER = "/.claude/worktrees/"
PIN_SPACE = "refs/worktrees/"
LEASE_ADVICE = (
    "A lease tree commits on its detached HEAD with the pathspec form and stops there. Landing is\n"
    "the lead's, in the main checkout: `./run.sh worktree land <id>` prints the cherry-picks and\n"
    "the gitlink commits (agent/plans/PLAN-worktree-lease.md, Design 3)."
)


def lease_root(directory: str) -> str:
    """The lease tree `directory` sits in, "" when it sits in none. A submodule tree inside a lease answers that lease.

    A LEASE IS A LINKED TREE BELOW `<main>/.claude/worktrees/<id>` WHOSE COMMON GIT DIRECTORY IS `<main>/.git` OR A MODULE STORE UNDER IT. The linked test keeps out a plain repository at such a path, and the store test keeps out a tree another checkout made there. An operator's `.worktrees/<MMDD-N>` has no such path and stays a real second checkout.

    NO SUBPROCESS UNLESS THE PATH HAS THE HOLDER: a directory with no holder in its realpath cannot sit below one, and every commit and push in the main checkout comes through here. `foreign=True` because git-level hooks carry `GIT_DIR`, and the question is about the directory.
    """
    if not directory:
        return ""
    real = os.path.realpath(directory)
    prefix, found, rest = (real + "/").partition(LEASE_HOLDER)
    name = rest.split("/", 1)[0]
    if not found or not name:
        return ""
    answer = git(
        ["rev-parse", "--path-format=absolute", "--git-common-dir", "--absolute-git-dir"],
        cwd=real,
        foreign=True,
    )
    lines = (answer or "").split("\n")
    if len(lines) != 2:
        return ""
    common, own = (os.path.realpath(line) for line in lines)
    store = prefix + "/.git"
    if common == own or not (common == store or common.startswith(store + "/modules/")):
        return ""
    return prefix + LEASE_HOLDER + name


def diff_changes(repo_root: str, *spec: str) -> tuple[set[str], set[str]] | None:
    """`(changed paths, the gitlinks among them)` from `git diff --raw <spec>`, None when git cannot answer. A mode of 160000 on either side is a gitlink. `--ignore-submodules=none` because a `submodule.<name>.ignore` setting would hide exactly those rows."""
    out = git(
        ["diff", "--raw", "--no-renames", "--no-abbrev", "--ignore-submodules=none", "-z", *spec],
        cwd=repo_root,
    )
    if out is None:
        return None
    fields = out.split("\0")
    paths: set[str] = set()
    links: set[str] = set()
    for meta, path in zip(fields[0::2], fields[1::2], strict=False):
        paths.add(path)
        if "160000" in meta.lstrip(":").split()[:2]:
            links.add(path)
    return paths, links


def lease_commit_offenders(paths: typing.Iterable[str], links: typing.Iterable[str]) -> list[str]:
    """What a lease may not commit, labelled: a gitlink, and anything under `agent/`. Both land from the main checkout."""
    gitlinks = set(links)
    out = []
    for path in sorted(set(paths)):
        if path in gitlinks:
            out.append("%s (a gitlink)" % path)
        elif path == "agent" or path.startswith("agent/"):
            out.append(path)
    return out


# --------------------------------------------------------------------------- branches ---------------------------------------------------------------------------


def _gh_lines(repo_root: str, args: list[str]) -> list[str]:
    """`gh <args>` stdout words, raising `GhUnavailableError` when gh cannot answer."""
    try:
        proc = subprocess.run(
            ["gh", *args], cwd=repo_root, capture_output=True, check=False, timeout=30
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GhUnavailableError(str(exc)) from exc
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        raise GhUnavailableError(err or "gh exited %d" % proc.returncode)
    return proc.stdout.decode("utf-8", "replace").split()


# `gh pr list --head <branch> ...` (the branch goes after `--head`) and the day's consumed heads.
GH_PR_STATES = ("pr", "list", "--head", "--state", "all", "--json", "state", "--jq", ".[].state")
GH_PR_HEADS = (
    *("pr", "list", "--state", "all", "--limit", "100"),
    *("--json", "headRefName", "--jq", ".[].headRefName"),
)


def _gone_upstream(repo_root: str, branch: str) -> bool:
    track = git(
        ["for-each-ref", "--format=%(upstream:track)", "refs/heads/" + branch], cwd=repo_root
    )
    return (track or "").strip() == "[gone]"


def remote_branch_present(repo_root: str, branch: str) -> bool:
    """Whether any remote-tracking ref still names `branch` (`refs/remotes/<remote>/<branch>`)."""
    out = git(["for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/"], cwd=repo_root)
    return branch in (out or "").split("\n")


# --------------------------------------------------------------------------- the landing tree ---------------------------------------------------------------------------
#
# TWO TREES, ONE LIVE BRANCH EACH (agent/plans/PLAN-two-track-merge-dev.md, box LT1). A static linked worktree, the LANDING tree, holds the open PR's `MMDD-N` branch, and the main checkout, the DEVELOPMENT tree, holds the next one. The binding is one record in the COMMON git directory, so every tree of the repository reads the same file: `LANDING_RECORD_NAME` with exactly the keys of `LANDING_RECORD_KEYS`, `path` the landing tree's absolute realpath and `branch` its `MMDD-N` name. The landing verb writes it with `write_landing_record`.
#
# STRICT READING. A record that fails any check (unreadable, not a JSON object, a missing or extra key, a relative path, a branch off the shape, a path that is not a tree of this repository) binds nothing: `landing_record` answers None and `landing_record_problem` names the defect, so a guard can report it. A half-trusted record would hide a live branch from the one-branch rule. With no record the rule reads exactly as before the binding existed.

LANDING_RECORD_NAME = "rediacc-landing.json"
LANDING_RECORD_KEYS = ("path", "branch")
ROLE_LANDING = "landing"
ROLE_DEVELOPMENT = "development"


def landing_record_path(repo_root: str) -> str:
    """Where the record of `repo_root`'s repository lives (its common git dir), "" when git cannot say."""
    common = common_dir(repo_root)
    return os.path.join(common, LANDING_RECORD_NAME) if common else ""


def read_landing_record(repo_root: str) -> tuple[dict[str, str] | None, str]:
    """`(record, problem)`: the validated record and "", `(None, "")` when there is none, or `(None, <defect>)` when one exists and fails a check."""
    where = landing_record_path(repo_root)
    if not where or not os.path.lexists(where):
        return None, ""
    try:
        with open(where, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        return None, "%s is unreadable: %s" % (where, exc)
    if not isinstance(data, dict) or sorted(data) != sorted(LANDING_RECORD_KEYS):
        return None, "%s is not an object with exactly the keys %s" % (
            where,
            ", ".join(LANDING_RECORD_KEYS),
        )
    path, branch = data["path"], data["branch"]
    if not isinstance(path, str) or not isinstance(branch, str):
        return None, "%s holds a non-string path or branch" % where
    if not os.path.isabs(path) or os.path.realpath(path) != path:
        return None, "%s: path `%s` is not an absolute realpath" % (where, path)
    if not BRANCH_SHAPE.match(branch):
        return None, "%s: branch `%s` is not an MMDD-N name" % (where, branch)
    if not os.path.isdir(path):
        return None, "%s: path `%s` does not exist" % (where, path)
    if common_dir(path) != common_dir(repo_root):
        return None, "%s: path `%s` is not a tree of this repository" % (where, path)
    if not _is_linked_tree(path):
        return None, "%s: path `%s` is not the toplevel of a linked tree" % (where, path)
    return {"path": path, "branch": branch}, ""


def _is_linked_tree(path: str) -> bool:
    """Whether `path` is the toplevel of a LINKED tree (its own git dir differs from the common one).

    The landing tree is always a linked tree. A record naming the main checkout would make the development tree read as the landing tree, so its live set would shrink to the record's branch and the one-branch rule would admit a second branch there (review finding fab1b63d.1); a record naming a subdirectory would bind nothing a toplevel matches.
    """
    answer = git(
        ["rev-parse", "--path-format=absolute", "--show-toplevel", "--absolute-git-dir"],
        cwd=path,
        foreign=True,
    )
    lines = (answer or "").split("\n")
    if len(lines) != 2:
        return False
    top, own = (os.path.realpath(line) for line in lines)
    return top == os.path.realpath(path) and own != common_dir(path)


def landing_record(repo_root: str) -> dict[str, str] | None:
    """The validated landing record of `repo_root`'s repository, None when there is none or it fails a check."""
    return read_landing_record(repo_root)[0]


def landing_record_problem(repo_root: str) -> str:
    """Why an existing landing record binds nothing, "" when it is valid or absent."""
    return read_landing_record(repo_root)[1]


def write_landing_record(repo_root: str, path: str, branch: str) -> str:
    """Bind the landing tree `path` to `branch` for `repo_root`'s repository and answer the record's path.

    Raises ValueError on a branch off the shape, a path that is not a tree of this repository or not the toplevel of a linked tree (the main checkout is never the landing tree), or a repository git cannot place. The write is atomic (a sibling temporary file, then a rename), so a reader never sees half a record.
    """
    if not BRANCH_SHAPE.match(branch):
        raise ValueError("branch `%s` is not an MMDD-N name" % branch)
    real = os.path.realpath(path)
    where = landing_record_path(repo_root)
    if not where:
        raise ValueError("no git repository at %s" % repo_root)
    if not os.path.isdir(real) or common_dir(real) != common_dir(repo_root):
        raise ValueError("`%s` is not a tree of this repository" % real)
    if not _is_linked_tree(real):
        raise ValueError("`%s` is not the toplevel of a linked tree" % real)
    temp = "%s.%d.tmp" % (where, os.getpid())
    try:
        with open(temp, "w", encoding="utf-8") as handle:
            json.dump({"path": real, "branch": branch}, handle, indent=2, sort_keys=True)
            handle.write("\n")
        os.replace(temp, where)
    except BaseException:
        # A failed write leaves no stray temporary file in the common git dir (review finding fab1b63d.2).
        if os.path.lexists(temp):
            os.unlink(temp)
        raise
    return where


def _tree_top(repo_root: str) -> str:
    top = git(["rev-parse", "--show-toplevel"], cwd=repo_root, foreign=True) if repo_root else None
    return os.path.realpath(top) if top else ""


def _role(repo_root: str, record: dict[str, str] | None) -> str:
    if record and _tree_top(repo_root) == record["path"]:
        return ROLE_LANDING
    return ROLE_DEVELOPMENT


def tree_binding(repo_root: str) -> tuple[dict[str, str] | None, str]:
    """`(record, role)` for `repo_root`: its own repository's record, else, for a submodule, the superproject's (box LT11).

    A SUBMODULE READS THE CONSOLE'S RECORD THROUGH ITS SUPERPROJECT. The landing verb gives each submodule tree a branch named after the console's, from the one module store both submodule trees share, so that store holds the landing name and the development name together. Its own common dir holds no record, and without this lookup each submodule tree saw both names live. The role is the superproject tree's: a submodule tree inside the landing tree is a landing tree. `(None, ROLE_DEVELOPMENT)` when neither repository holds a valid record.
    """
    record = landing_record(repo_root)
    if record is not None:
        return record, _role(repo_root, record)
    parent = (
        git(["rev-parse", "--show-superproject-working-tree"], cwd=repo_root, foreign=True)
        if repo_root and os.path.isdir(repo_root)
        else None
    )
    if parent:
        record = landing_record(parent)
        if record is not None:
            return record, _role(parent, record)
    return None, ROLE_DEVELOPMENT


def tree_role(repo_root: str) -> str:
    """`ROLE_LANDING` when `repo_root` sits in the tree the landing record binds (a submodule tree inside it included), else `ROLE_DEVELOPMENT` (also with no valid record)."""
    return tree_binding(repo_root)[1]


def main_checkout(repo_root: str) -> str:
    """The main checkout of `repo_root`'s repository (the directory holding its common `.git`), "" when the common dir is no `.git` directory (a bare store, a module store)."""
    common = common_dir(repo_root)
    return os.path.dirname(common) if common and os.path.basename(common) == ".git" else ""


def bound_trees(root: str) -> list[str]:
    """The trees a command typed from `root` may act on as this project's own: `root` first, then, when the landing record binds a sibling, the other bound tree (box LT11).

    From the main checkout the other tree is the record's landing path; from the landing tree it is the main checkout, the directory of the common git dir. Any other `root` (a lease tree, a scratch repository) and a repository with no valid record answer `[root]` alone, so every caller reads exactly what `is_inside(path, root)` read before the binding existed.
    """
    if not root:
        return []
    record = landing_record(root)
    if record is None:
        return [root]
    top, main = _tree_top(root), main_checkout(root)
    if not main or top not in (main, record["path"]):
        return [root]
    other = record["path"] if top == main else main
    return [root, other]


def is_ours(path: str, root: str, trees: list[str] | None = None) -> bool:
    """Whether `path` is inside one of `bound_trees(root)` (`trees`, when the caller already holds them): the bound-tree spelling of `is_inside(path, root)`, identical to it with no landing record."""
    return any(is_inside(path, tree) for tree in (bound_trees(root) if trees is None else trees))


def command_tree(project_dir: str, cwd: str) -> str:
    """The bound tree a command typed in `cwd` belongs to: the sibling bound tree when `cwd` lies inside it, else `project_dir` (box LT11; the post-bash hooks of box LT13 read the branch and file the review there).

    With no landing record, a `project_dir` that is neither bound tree, or a `cwd` outside the sibling, the answer is `project_dir` itself, the reading before the landing tree existed. A `cwd` in a submodule of the sibling answers the sibling: the console tree is the one whose branch and PR the command serves.
    """
    # A command typed in the project directory itself reads no record: no git call, the hot path of every post-bash hook.
    if not cwd or not project_dir or is_inside(cwd, project_dir):
        return project_dir
    trees = bound_trees(project_dir)
    if len(trees) < 2:
        return project_dir
    return next((tree for tree in trees[1:] if is_inside(cwd, tree)), project_dir)


def submodule_paths(tree: str) -> list[str]:
    """The checkouts `tree`'s `.gitmodules` registers and that exist, as absolute paths. A repository that merely sits inside the tree (gitignored, cloned beside the submodules) is not one."""
    listing = git(
        ["config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.path$"],
        cwd=str(tree),
        foreign=True,
    )
    out = []
    for line in (listing or "").splitlines():
        parts = line.split(None, 1)
        if len(parts) == 2 and os.path.exists(os.path.join(str(tree), parts[1].strip(), ".git")):
            out.append(os.path.join(str(tree), parts[1].strip()))
    return out


def owning_tree(repo: str, trees: typing.Iterable[str]) -> str | None:
    """The tree of `trees` (normally `bound_trees(root)`) that `repo` is, or whose `.gitmodules` registers it; None when it belongs to none. Membership is registration, not location: a gitignored repository inside a tree belongs to no tree."""
    real = os.path.realpath(str(repo))
    for tree in trees:
        if real == os.path.realpath(str(tree)) or real in {
            os.path.realpath(p) for p in submodule_paths(str(tree))
        }:
            return tree
    return None


def misplaced_branch(repo_root: str) -> str:
    """The branch checked out in the wrong tree, "" when none: the record's branch in a development tree, or any other branch in the landing tree. A detached HEAD is never misplaced, and with no valid record nothing is. A submodule tree reads its superproject's record (`tree_binding`)."""
    record, role = tree_binding(repo_root)
    if record is None:
        return ""
    current = current_branch(repo_root, foreign=True)
    if not current:
        return ""
    if role == ROLE_LANDING:
        return current if current != record["branch"] else ""
    return current if current == record["branch"] else ""


def live_branches(repo_root: str, gh: bool = True) -> list[str]:
    """The live non-`main` local branches.

    A branch stops being live once its PR is MERGED or CLOSED, none is OPEN, AND its remote branch is gone (`gh=True`, raising `GhUnavailableError` when gh cannot answer). The last condition is box M6 of PLAN-plan-per-pr-loop (operator ruling 2026-10-02): the next `MMDD-N` is cut only after the previous PR merged and its branch was deleted, and "deleted" is read locally as no remote-tracking ref left for it (GitHub's delete-on-merge, then `git fetch --prune`). With `gh=False`, the git-level reading, the only local signal is an upstream that is configured and gone (`[gone]` after a prune), which is what a merged-and-deleted PR head leaves behind.

    A VALID LANDING RECORD SPLITS THE SET BY TREE: in the landing tree only the record's branch can be live, and in a development tree every branch but the record's can, so each tree sees its own branch and a third one still counts where branches are cut. A submodule tree splits by the superproject's record (`tree_binding`). No record, or a defective one, leaves the set exactly as it was.
    """
    record, role = tree_binding(repo_root)
    out = []
    for branch in local_branches(repo_root):
        if branch == "main":
            continue
        if record is not None and (branch == record["branch"]) != (role == ROLE_LANDING):
            continue
        if gh:
            states = _gh_lines(repo_root, [*GH_PR_STATES[:3], branch, *GH_PR_STATES[3:]])
            if states and "OPEN" not in states and not remote_branch_present(repo_root, branch):
                continue
        elif _gone_upstream(repo_root, branch):
            continue
        out.append(branch)
    return out


def next_branch_name(repo_root: str, today: str, gh: bool = True) -> str:
    """Today's `MMDD-(MAX+1)`.

    MAX comes from every name the day has consumed: PR heads (a merged PR's branch is deleted, so only `gh` still remembers it; the 2026-08-26 double pick of 0826-1 is why), local branches and remote-tracking refs. `today` is passed in rather than read here, so the guard that calls this is the one holding the clock and the differential's frozen clock reaches it. With `gh=True` a `gh` that cannot answer raises `GhUnavailableError`: a MAX computed without the consumed heads is exactly how a name gets picked twice.
    """
    names = list(local_branches(repo_root))
    remotes = git(["for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/"], cwd=repo_root)
    names.extend(r for r in (remotes or "").split("\n") if r)
    if gh:
        names.extend(_gh_lines(repo_root, list(GH_PR_HEADS)))
    top = 0
    pat = re.compile(r"^%s-([0-9]+)$" % re.escape(today))
    for name in names:
        match = pat.match(name)
        if match:
            top = max(top, int(match.group(1)))
    return "%s-%d" % (today, top + 1)


def pushed_live_branches(repo_root: str, remote: str, sha: str) -> list[str]:
    """Every `MMDD-N` branch whose pushed tip on `remote` (`refs/remotes/<remote>/<b>`) is exactly `sha`, sorted. Read from the remote-tracking refs, never from the checkout."""
    out = git(
        [
            "for-each-ref",
            "--points-at",
            sha,
            "--format=%(refname)",
            "refs/remotes/%s/" % remote,
        ],
        cwd=repo_root,
    )
    prefix = "refs/remotes/%s/" % remote
    names = [line[len(prefix) :] for line in (out or "").split("\n") if line.startswith(prefix)]
    return sorted(n for n in names if BRANCH_SHAPE.match(n))


def ff_fallback_refusal(repo_root: str, remote: str, live: str, sha: str, base: str) -> str:
    """ "" when pushing `sha` to `main` is the fast-forward fallback's local half, else why not.

    Box M2 of PLAN-plan-per-pr-loop (operator ruling 2026-10-02): when GitHub cannot rebase the open PR, `main` may move by ONE direct push, and only as a fast-forward to a live branch's pushed tip. The local facts, shared by the pre-bash guard and the git-level `pre-push` hook: `sha` is exactly the tip of an `MMDD-N` branch on `remote` (what a PR's head is, once pushed), and `base` (the remote's current `main`) is an ancestor of `sha`. The pre-bash guard adds the facts only `gh` holds: that branch's open PR has `sha` as its head, with CI Complete green on it.

    THE BRANCH IS READ FROM THE PUSHED COMMIT, NOT FROM THE CHECKOUT (worklist #c1474aae). On 2026-10-08 the operator parked 1007-1's local commits onto a new branch 1008-1, and `git push origin origin/1007-1:main` was refused as "not the live branch 1008-1" although PR #599's head 6779389a9 met every condition. `live` is the branch the caller names (the guard's refspec source, or the checkout's branch, which is all the git-level hook can see; "" when the source is a sha, since the guard passes `named or ""`), and it only sharpens the refusal: any `MMDD-N` branch whose pushed tip is `sha` admits it.
    """
    branches = pushed_live_branches(repo_root, remote, sha)
    if not branches:
        tip = ""
        if BRANCH_SHAPE.match(live or ""):
            tip = (
                git(
                    ["rev-parse", "--verify", "-q", "refs/remotes/%s/%s^{commit}" % (remote, live)],
                    cwd=repo_root,
                )
                or ""
            )
        if tip:
            return (
                "`%s` is not the pushed tip of `%s` (`%s/%s` is `%s`) nor of any other MMDD-N branch on `%s`"
                % (
                    sha[:12],
                    live,
                    remote,
                    live,
                    tip[:12],
                    remote,
                )
            )
        return "`%s` is not the pushed tip of any MMDD-N branch on `%s`" % (sha[:12], remote)
    if git(["merge-base", "--is-ancestor", base, sha], cwd=repo_root) is None:
        return "`%s` is not a fast-forward of `main` (`%s` is not its ancestor)" % (sha[:12], base)
    return ""


# --------------------------------------------------------------------------- parsing git invocations ---------------------------------------------------------------------------


def git_split(argv: list[str]) -> tuple[list[str], str, list[str]]:
    """`(global options, subcommand, subcommand args)` for a `git` argv (the name excluded). The options taking a separate value are `shellscan.GIT_GLOBAL_WITH_VALUE`, the walk's own list (#d5d33bee)."""
    from rediacc_hooks import shellscan

    k = 0
    while k < len(argv):
        arg = argv[k]
        if arg in shellscan.GIT_GLOBAL_WITH_VALUE and k + 1 < len(argv):
            k += 2
            continue
        if arg.startswith("-"):
            k += 1
            continue
        return argv[:k], arg, argv[k + 1 :]
    return argv, "", []


def _base(name: str) -> str:
    return name.rsplit("/", 1)[-1]


def runs(cmd: str) -> list:
    """Every simple command bash would run in `cmd`, from the shared lexer's walk."""
    from rediacc_hooks import shellscan

    return list(shellscan._analyse(cmd).runs)


def run_dir(run, base: str) -> str:
    """The absolute directory a walked command runs in, from `base`. A kept `<name>/..` pair of a physical change (`git -C <link>/..`, `cd -P`) is resolved on disk (`_git_target.land`): normalised as text it named the link's own directory, and block_rebase_over_foreign_dirt admitted `git -C <link>/.. rebase` over this checkout's dirt (2026-12-02)."""
    from rediacc_hooks.guards import _git_target

    rel = run.git_dir if run.git_sub is not None else run.cwd
    if rel is None:
        return base
    # `<link>/..` from the walk's root is the text "." and a pair kept on disk, so the pair is read before "." can mean `base`.
    return _git_target.land(base, rel) if rel not in ("", ".") or hasattr(rel, "physical") else base


def git_runs(cmd: str, sub: str | None = None) -> list:
    """Every `git` invocation bash would run in `cmd` (optionally only subcommand `sub`), in order."""
    return [r for r in runs(cmd) if _base(r.name) == "git" and (sub is None or r.git_sub == sub)]


def push_texts(cmd: str) -> str:
    """Every `git push` bash would run in `cmd`, one per line, re-spelled as `git push <args>` with the global options dropped.

    WHY. The push guards match `git push ...` as text, and `git -C <dir> push`, `git -c k=v push` and `git --no-pager push` put words between `git` and `push`: measured 2026-10-02, `git -C . push origin HEAD:main` and `git -c a=b push -f origin x` both passed the pre-bash chain at rc 0. Appending this canonical spelling to the text a guard scans closes that class for every pattern at once.
    """
    lines = []
    for run in git_runs(cmd, "push"):
        _, _, args = git_split(run.argv)
        lines.append(" ".join(["git", "push", *args]))
    return "\n".join(lines)


def effective_dir(run, base: str, created=frozenset()) -> str:
    """The directory git really runs in for a walked command.

    A `cd` bash cannot perform (its directory neither exists nor is created by the same command, `created` from `created_dirs`) leaves the shell in `base`, so the command's own `-C` flags are applied to `base` instead: after `cd /nonexistent; git commit` git commits in `base` (#5810a9f3 class sweep). A `-C` into a missing directory is different: git refuses to run at all, so that path is returned as is and resolves to no repository.
    """
    rel = run.cwd
    cd_dir = (
        base
        if rel in (None, "", ".")
        else os.path.normpath(rel if rel.startswith("/") else os.path.join(base, rel))
    )
    made = any(cd_dir == c or cd_dir.startswith(c.rstrip("/") + "/") for c in created)
    if os.path.isdir(cd_dir) or made:
        return run_dir(run, base)
    if run.git_sub is None:
        return base
    from rediacc_hooks import shellscan
    from rediacc_hooks.guards import _git_target

    return _git_target.land(base, shellscan._git_invocation(run.argv, base)[1])


def run_repo(run, base: str, created=frozenset(), root: str = "") -> str:
    """The toplevel of the repository a walked command acts on, "" when it resolves to none (see `effective_dir` for a failed `cd`).

    A run whose landing a repository variable or a moving global option leaves unknown (`shellscan.git_run_scope_doubt`) answers `toplevel(root)`, this checkout, when the caller passes `root`, and "" otherwise. A caller that skips a repository outside this checkout passes `root`, so the doubt is judged here; a caller that ADMITS only a run it placed inside this checkout (a lease push, the mirror push) passes none, so a doubt never reaches its admission.
    """
    from rediacc_hooks import shellscan

    if shellscan.git_run_scope_doubt(run):
        return toplevel(root) if root else ""
    return toplevel(effective_dir(run, base, created))


def created_dirs(cmd: str, base: str) -> frozenset:
    """The directories `cmd` creates before using them (shellscan._created_dirs), for `run_repo` and `scoped_repo`."""
    from rediacc_hooks import shellscan

    return frozenset(shellscan._created_dirs(runs(cmd), base))


def common_dir(directory: str) -> str:
    """The absolute, resolved git common dir of the repository `directory` sits in, "" when git cannot say (no repository, no directory, git not answering)."""
    if not directory or not os.path.isdir(directory):
        return ""
    got = git(
        ["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=directory, foreign=True
    )
    return os.path.realpath(got) if got else ""


# A PUSH PUBLISHES TO ITS PUSH URL, not to the directory it runs in (#f2e3507a, measured 2026-11-11): a scratch repository whose `origin` is this checkout's GitHub repository force-pushed `main` past block_git_force_push and block_push_to_protected_branch, which placed it by its directory, while a push to a local bare remote publishes nothing anyone else reads. A verb that can repoint a remote earlier in the same command makes the destination read at hook time stale.
_REMOTE_EDIT_VERBS = ("remote", "config", "clone")
_SCP_LIKE = re.compile(r"^[^/]*:")


def _edits_remotes(cmd: str) -> bool:
    """Does `cmd` run a git verb that can add or repoint a remote (`remote`, `config`, `clone`) anywhere, so a push in it may go where the hook-time config does not say?"""
    from rediacc_hooks import shellscan

    for r in shellscan.every_run(cmd):
        if _base(r.name) != "git":
            continue
        _, sub, _args = git_split(list(r.xargv if r.xargv is not None else r.argv))
        if sub in _REMOTE_EDIT_VERBS:
            return True
    return False


def _config_get(directory: str, *args: str) -> str:
    return git(["config", *args], cwd=directory, foreign=True) or ""


def _default_push_remote(directory: str) -> str:
    """The remote a `git push` with no repository operand sends to, in git's order: `branch.<b>.pushRemote`, `remote.pushDefault`, `branch.<b>.remote`, then `origin`."""
    branch = current_branch(directory, foreign=True)
    keys = ["remote.pushDefault"]
    if branch:
        keys = ["branch.%s.pushRemote" % branch, "remote.pushDefault", "branch.%s.remote" % branch]
    for key in keys:
        got = _config_get(directory, "--get", key)
        if got:
            return got
    return "origin"


_UNRESOLVED_MARKS = ("$", "`", "\0")
_SCP_URL = re.compile(r"^(?:[^@/]+@)?[^:/]+:(.*)$")


def _url_key(url: str) -> str:
    """The repository path a network URL names, lowercased, with no host, user, port, leading or trailing slash or `.git`: `https://github.com/o/r.git`, `git@github.com:o/r` and `ssh://git@gh-alias:22/o/r/` all key `o/r`. The host is left out on purpose, so an ssh host alias (`git@gh:o/r`) still matches. "" when none can be read."""
    if any(m in url for m in _UNRESOLVED_MARKS):
        return ""
    if "://" in url:
        path = url.split("://", 1)[1].partition("/")[2]
    else:
        m = _SCP_URL.match(url)
        path = m.group(1) if m else ""
    path = path.strip("/").lower()
    return path.removesuffix(".git")


def _our_url_keys(root: str) -> set[str]:
    """The `_url_key` of every repository a push from this checkout could publish to: each `url`/`pushurl` of this checkout's remotes, each submodule's `.gitmodules` URL and its own remotes, and the console's GitHub repository (`wellknown.GH_REPO`), which stands even when the config cannot be read."""
    from rediacc_hooks import wellknown

    remote_rx = r"^remote\..*\.(url|pushurl)$"
    urls = [s.partition(" ")[2] for s in _config_get(root, "--get-regexp", remote_rx).split("\n")]
    modules = os.path.join(root, ".gitmodules")
    if os.path.isfile(modules):
        listing = _config_get(root, "-f", modules, "--get-regexp", r"^submodule\..*\.(url|path)$")
        for line in listing.split("\n"):
            key, _, value = line.partition(" ")
            if key.endswith(".url"):
                urls.append(value)
            elif key.endswith(".path") and os.path.isdir(os.path.join(root, value)):
                sub = _config_get(os.path.join(root, value), "--get-regexp", remote_rx)
                urls.extend(s.partition(" ")[2] for s in sub.split("\n"))
    keys = {_url_key(u) for u in urls if u}
    keys.add(str(wellknown.GH_REPO).lower())
    keys.discard("")
    return keys


def _url_elsewhere(url: str, directory: str, root: str, ours: set[str]) -> bool:
    """Does a push to `url` from `directory` publish nothing this checkout's policy reads?

    A path on this machine (plain, relative to `directory`, or `file://`) answers True unless it is inside `root` or a repository sharing this checkout's git store. A network URL answers True only when its repository path (`_url_key`) is none of `ours`. A `~`, an unexpanded word and a URL no key can be read from answer False.
    """
    if any(m in url for m in _UNRESOLVED_MARKS):
        return False
    if url.startswith("file://"):
        path = url[len("file://") :]
    elif "://" in url or _SCP_LIKE.match(url):
        key = _url_key(url)
        return bool(key) and key not in ours
    else:
        path = url
    if not path or path.startswith("~"):
        return False
    path = os.path.normpath(os.path.join(directory, path))
    if is_inside(path, root):
        return False
    store = common_dir(root)
    theirs = common_dir(path)
    return not (theirs and (not store or is_inside(theirs, store)))


def push_elsewhere(run, directory: str, root: str, cmd: str | None = None) -> bool:
    """Does the walked `git push` `run`, running in `directory`, send only to repositories this checkout's policy does not read: a local repository outside this checkout's store, or a network repository that is none of this checkout's own (`_our_url_keys`)?

    False on every doubt: a global option but `-C` (`-c remote.<r>.pushurl=...` repoints the push), a `remote`/`config`/`clone` run in the same `cmd`, a `url.*.insteadOf`/`pushInsteadOf` rewrite, an option git itself refuses, a configured remote whose push URL git cannot read, and any URL `_url_elsewhere` does not place. `cmd` is the whole command; without it the same-command check is skipped, so every guard caller passes it.
    """
    argv = list(run.xargv if run.xargv is not None else run.argv)
    globs, _sub, args = git_split(argv)
    k = 0
    while k < len(globs):
        if globs[k] == "-C" and k + 1 < len(globs):
            k += 2
            continue
        return False
    if cmd is not None and _edits_remotes(cmd):
        return False
    from rediacc_hooks import shellscan

    parsed = shellscan.git_push_args(args)
    if parsed.problems:
        return False
    exists = os.path.isdir(directory)
    if exists and _config_get(directory, "--get-regexp", r"^url\..*insteadof$"):
        return False
    dest = parsed.operands[0] if parsed.operands else (parsed.last("repo") or "")
    if not dest:
        dest = _default_push_remote(directory) if exists else "origin"
    remotes = (git(["remote"], cwd=directory, foreign=True) or "").split("\n") if exists else []
    if dest in remotes:
        got = git(["remote", "get-url", "--push", "--all", dest], cwd=directory, foreign=True)
        urls = [u for u in (got or "").split("\n") if u.strip()]
        if not urls:
            return False
    else:
        # Not a configured remote, so git reads the word as a URL or a path: a fresh `git init` has no `origin`, and `git push origin` there names a directory `origin` that holds nothing.
        urls = [dest]
    ours = _our_url_keys(root)
    return all(_url_elsewhere(u, directory, root, ours) for u in urls)


def scoped_repo(
    run,
    base: str,
    root: str,
    created=frozenset(),
    cmd: str | None = None,
    judged: str = "",
    trees: list[str] | None = None,
) -> str:
    """Where a walked command acts, for a guard that judges only this checkout and its submodules.

    The toplevel when the directory is a repository; else the directory ITSELF when it lies outside `root`; else "" (a directory inside `root` that names no repository, which git refuses and a guard keeps judging as this checkout). WHY THE SECOND ARM: `git init -q /tmp/x && cd /tmp/x && git branch feat` is one command, so at hook time `/tmp/x` is no repository yet and `toplevel` answers "", which every caller read as "judge this checkout" and refused a fixture it has no business with (finding #5810a9f3). Callers test `is_inside(result, root)`, and a directory outside `root` fails it, so the fixture is let through.

    THE DOUBTS JUDGE THIS CHECKOUT, answering `judged`: "" by default, which every caller of the `not repo or is_inside(repo, root)` shape judges as this checkout, and this checkout's toplevel for a caller that reads "" as a directory git refuses (`branch_creations`). A repository variable or a moving global option (`shellscan.git_run_scope_doubt`): `GIT_DIR=<this checkout>/.git git -C <scratch> commit` commits here. And a `git push` outside `root` that `push_elsewhere` cannot place on this machine: a push publishes to its URL, so a scratch clone whose `origin` is this checkout's repository publishes as surely as this checkout would. `cmd`, the whole command, feeds that check its same-command remote edits.

    BOTH BOUND TREES ARE THIS CHECKOUT (box LT11). A directory inside either bound tree that names no repository judges as this checkout (""). A push typed in the sibling tree (the landing tree from the main checkout, the main checkout from the landing tree) to a repository this checkout's policy reads answers the sibling's own toplevel ONLY for a caller that passes `trees` (`bound_trees(root)`), because it tests the answer with `is_ours`. A caller that passes none still tests `is_inside(answer, root)`, which would read that toplevel as foreign and let the push through unjudged, so it keeps `judged`, the answer before the binding. With no record the trees are `[root]` and every answer is the one before the binding.
    """
    from rediacc_hooks import shellscan

    if shellscan.git_run_scope_doubt(run):
        return judged
    aware = trees is not None
    if trees is None:
        trees = bound_trees(root)
    directory = run_dir(run, base)
    top = toplevel(directory)
    if not top:
        if is_ours(directory, root, trees):
            return ""
        # An outside directory that does not exist and that this command does not create is a `cd` bash cannot perform: after `cd /nonexistent; git push --force origin main` git runs in THIS checkout, so it is judged as this checkout (shellscan._resolve_root keeps the same rule).
        made = any(directory == c or directory.startswith(c.rstrip("/") + "/") for c in created)
        if not (os.path.isdir(directory) or made):
            return ""
        top = directory
    if (
        run.git_sub == "push"
        and not is_inside(top, root)
        and not push_elsewhere(run, directory, root, cmd)
    ):
        return top if aware and is_ours(top, root, trees) else judged
    return top


def foreign_only(ev, cmd: str, subs: tuple[str, ...] | None = None) -> bool:
    """Whether every `git` invocation in `cmd` (only those running a subcommand in `subs`, when given) acts on a directory OUTSIDE this checkout, so a guard that judges only the console and its submodules has nothing to say.

    False when `cmd` holds no such invocation, and false as soon as ONE of them lands in this checkout, in a submodule of it, or in a directory inside it that names no repository (see `scoped_repo`). The directory is resolved per invocation from its own `cd` and `-C`, starting at the tool call's `cwd`. A submodule is a different toplevel and is NOT foreign: only the path test decides. "This checkout" is either bound tree (`is_ours`, box LT11): a landing commit is never foreign to the development session, nor a development commit to the landing session.
    """
    root = ev.env("CLAUDE_PROJECT_DIR") or git(["rev-parse", "--show-toplevel"]) or ""
    if not root:
        return False
    from rediacc_hooks import shellscan

    # A repository variable spelled anywhere, or carried by the hook's own environment, can send every git of the line to this checkout; `scoped_repo` reads each run's own variables and options.
    if shellscan.git_scope_doubt_text(cmd):
        return False
    base = ev.field("cwd") or root
    picked = [r for r in git_runs(cmd) if subs is None or r.git_sub in subs]
    # The line's own `git init <dir>` / `git clone` setup reads as this checkout's directory and is never what the guard judges, unless nothing else runs.
    picked = [r for r in picked if r.git_sub not in ("init", "clone")] or picked
    if not picked:
        return False
    created = shellscan._created_dirs(runs(cmd), base)
    trees = bound_trees(root)
    for run in picked:
        repo = scoped_repo(run, base, root, created, cmd, trees=trees)
        if not repo or is_ours(repo, root, trees):
            return False
    return True


def foreign_git_only(ev, cmd: str) -> bool:
    """`foreign_only` over every git invocation, and false when the command also runs `gh` (a PR or an API call names its repository by remote, not by directory)."""
    if any(_base(r.name) == "gh" for r in runs(cmd)):
        return False
    return foreign_only(ev, cmd)


def _branch_creation(args: list[str]) -> tuple[str, str] | None:
    """`(name, kind)` for `git branch <args>`, or None for a read, a delete or a list.

    Read by `shellscan.git_args("branch", ...)`, git's parse-options over the whole option table, and decided the way builtin/branch.c decides its mode (#d5d33bee): a delete, an explicit or implied list (`-l`, `--contains`, `--merged`, `--points-at`, ...), `--show-current`, `--edit-description`, an upstream change and `-a`/`-r` create nothing; a move or a copy creates its LAST operand; anything else with an operand creates the first. Measured on git 2.53.0, `git branch -v x`, `-vv x`, `-l --no-list x`, `--format f x`, `--column=never x` and `-d --no-delete x` each CREATED x, and the old flag-name membership read every one of them as a read; `--cop a x` copies to x, which it read as a branch called `a`.
    """
    from rediacc_hooks import shellscan

    parsed = shellscan.git_args("branch", args)
    names = parsed.operands
    if not names:
        return None
    if any(
        parsed.on(f)
        for f in (
            "delete",
            "D",
            "list",
            "show-current",
            "edit-description",
            "unset-upstream",
            "remotes",
            "all",
        )
    ):
        return None
    listing = ("contains", "no-contains", "with", "without", "merged", "no-merged", "points-at")
    if any(parsed.values(f) for f in listing) or parsed.last("set-upstream-to"):
        return None
    if parsed.on("move") or parsed.on("M"):
        return names[-1], "rename"
    if parsed.on("copy") or parsed.on("C"):
        return names[-1], "copy"
    return names[0], "branch"


def push_destinations(args: list[str]) -> list[tuple[str, str]]:
    """`(src, dst)` branch names for `git push <args>`, `refs/heads/` stripped.

    Read by `shellscan.git_push_args`, git's parse-options over `git push`'s whole option table (#d5d33bee). A delete, `--all` and `--mirror` name no branch being created (git 2.53.0 refuses `--all` or `--mirror` beside a refspec, and pushes only existing local branches without one), nor does `--tags` alone; `--tags` BESIDE a refspec pushes that refspec too. The last of a flag and its negation wins and a unique prefix is the option. Measured on git 2.53.0: `--tags origin HEAD:x`, `-d --no-delete origin HEAD:x`, `--all --no-all origin HEAD:x` and `--mirror --no-mirror origin HEAD:x` each CREATED x, and the flag-name membership this read until then took every one of them for a push creating nothing. A destination outside `refs/heads/` gives nothing.
    """
    from rediacc_hooks import shellscan

    parsed = shellscan.git_push_args(args)
    if parsed.on("delete") or parsed.on("all") or parsed.on("mirror"):
        return []
    specs = parsed.operands[1:]
    out = []
    for raw in specs:
        spec = raw.removeprefix("+")
        src, colon, dst = spec.partition(":")
        if not colon:
            dst = src
        if src == "" and colon:
            continue
        if dst.startswith("refs/") and not dst.startswith("refs/heads/"):
            continue
        out.append((src, dst.removeprefix("refs/heads/")))
    return out


def _creation_repo(run, start: str, root: str, created=frozenset(), cmd: str | None = None) -> str:
    """`scoped_repo` for a creation, with a doubt placed in this checkout rather than in "": block_second_branch skips a creation whose repository is "" (a directory git refuses), so `GIT_DIR=<this checkout>/.git git -C <scratch> branch x` and a scratch clone's push to this checkout's `origin` were let through (#f2e3507a)."""
    # The bound trees are passed (box LT11): a push typed in the landing tree, or in one of its submodule trees, is that tree's push, judged against its own branch; without them it resolved to this checkout's toplevel and was refused as naming a remote branch other than this tree's live one (2026-11-21, `git -C <landing>/private/renet push origin 1104-1`).
    return scoped_repo(
        run, start, root, created, cmd, judged=toplevel(root) or root, trees=bound_trees(root)
    )


def _git_creations(
    run, start: str, root: str, created=frozenset(), cmd: str | None = None
) -> list[Creation]:
    _, sub, args = git_split(run.argv)
    found: list[tuple[str, str]] = []
    if sub in ("checkout", "switch"):
        # git's own parse-options rules (`shellscan.git_checkout_args`/`git_switch_args`, #d2d5f89d): a bundle (`-qb x`, `-qc x`) and a unique prefix (`--cr x`, `--orph x`) create the branch they name. Measured on git 2.53.0, each of those created it; `_flag_value` saw none of them.
        from rediacc_hooks import shellscan

        if sub == "checkout":
            parsed = shellscan.git_checkout_args(args)
            names, kind = ("b", "B", "orphan"), "checkout-b"
        else:
            parsed = shellscan.git_switch_args(args)
            names, kind = ("create", "force-create", "orphan"), "switch-c"
        found.extend((v, kind) for n, v in parsed.flags if n in names and v)
    elif sub == "branch":
        hit = _branch_creation(args)
        if hit:
            found.append(hit)
    elif sub == "worktree" and args[:1] == ["add"]:
        # git's parse (`shellscan.git_args("worktree-add", ...)`, #d5d33bee): `-fb x` creates x as `-b x` does (git 2.53.0). block_worktree_add refuses every `git worktree add` from the Bash tool before this matters.
        from rediacc_hooks import shellscan

        parsed = shellscan.git_args("worktree-add", args[1:])
        value = parsed.last("b") or parsed.last("B")
        if value:
            found.append((value, "worktree"))
    elif sub == "push":
        repo = _creation_repo(run, start, root, created, cmd)
        heads = set(local_branches(repo)) if repo else set()
        for src, dst in push_destinations(args):
            # `git push origin v1.2` pushes a TAG, and so does `v1.2:v1.2`: a destination is a branch being named only when its source is not a tag, and a bare refspec only when it IS a local branch (anything else is a tag, a sha, or a refspec git itself will refuse).
            if not dst or (
                repo
                and git(["show-ref", "--verify", "-q", "refs/tags/" + src], cwd=repo) is not None
            ):
                continue
            if src == dst and src not in heads:
                continue
            found.append((dst, "push"))
        return [Creation(repo, name, kind) for name, kind in found]
    if not found:
        return []
    repo = _creation_repo(run, start, root, created, cmd)
    return [Creation(repo, name, kind) for name, kind in found]


def _gh_creations(
    run, start: str, root: str, created=frozenset(), cmd: str | None = None
) -> list[Creation]:
    """The branch a walked `gh` call creates: `gh pr create --head <name>` or a `gh api .../git/refs` POST.

    Read through `shellscan.gh_args`, the one pflag reader the gh guards share (#d2d5f89d), so every spelling gh accepts is the branch it names: `-H x`, `-Hx`, `-H=x` (`x`, never `=x`), `--head=x`, a bundle ending in it (`-dH x`), a `pr`-level flag before the verb (`gh pr -R r create -H x`), and a value-taking flag's value is never a flag (`-t --head` titles a PR "--head"). The REST form's method is `shellscan.gh_api_method` (`-XPOST`, `--method=POST`, `-X=POST`, or a field with no `-X`) and its endpoint the call's own operand, so a `git/refs` in a header or a `--jq` is no endpoint. Measured 2026-10-07 through dispatch.py, before this: `gh pr create -dH 0229-7` was admitted (rc=0) where `--head 0229-7` is refused, and `-H=0101-1` was refused as a branch called `=0101-1`.
    """
    from rediacc_hooks import shellscan

    parsed = shellscan.gh_args(run.argv)
    if parsed.on("help"):
        return []
    if parsed.command == ("pr", "create"):
        value = parsed.last("head")
        if value:
            return [
                Creation(
                    _creation_repo(run, start, root, created, cmd),
                    value.rsplit(":", 1)[-1],
                    "gh-pr-create",
                )
            ]
        return []
    if (
        parsed.command == ("api",)
        and "git/refs" in shellscan.gh_api_endpoint(parsed)
        and shellscan.gh_api_method(parsed) == "POST"
    ):
        fields = [v for n, v in parsed.flags if n in ("field", "raw-field")]
        ref = next((f.split("=", 1)[1] for f in fields if f.startswith("ref=")), "")
        name = ref.removeprefix("refs/heads/")
        return [Creation(_creation_repo(run, start, root, created, cmd), name, "gh-api-ref")]
    return []


def branch_creations(cmd: str, root: str, base: str | None = None) -> list[Creation]:
    """Every branch `cmd` would create, in every spelling, as bash would run it.

    `root` is this checkout; `base` is the directory the command starts in (the Bash tool's `cwd`), defaulting to `root`. A creation's `repo_root` is resolved from each invocation's own `cd`/`-C`, so the caller can exempt a repository outside `root` and apply the submodule rule inside it. A `rename` is reported too, so a name check still sees the new name; the one-branch rule lets it through, because the count stays at one.
    """
    start = base or root
    from rediacc_hooks import shellscan

    created = shellscan._created_dirs(runs(cmd), start)
    out: list[Creation] = []
    for run in runs(cmd):
        name = _base(run.name)
        if name == "git":
            out.extend(_git_creations(run, start, root, created, cmd))
        elif name == "gh":
            out.extend(_gh_creations(run, start, root, created, cmd))
    return out


# --------------------------------------------------------------------------- commit messages and paths ---------------------------------------------------------------------------

_CAT_HEREDOC = re.compile(
    r"^\$\(\s*cat\s+<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?\n(.*?)\n[ \t]*\1[ \t]*\n?\s*\)$",
    re.DOTALL,
)


class CommitArgs(typing.NamedTuple):
    messages: list[str]
    files: list[str]
    trailers: list[str]
    paths: list[str]
    flags: list[str]
    # `("ambiguous" | "unknown", spelling)` for each option git would refuse (and so commit nothing); see `shellscan.ParsedArgs.problems`.
    problems: tuple = ()


def parse_commit_args(args: list[str]) -> CommitArgs:
    """`git commit <args>` into its message values, `-F` files, trailers, pathspecs and the boolean options in force.

    Read by `shellscan.git_commit_args`, git's own parse-options rules over git's complete `git commit` option table (#d2d5f89d): a unique PREFIX of a long option is that option (`--fil f` is `--file f`, `--mess x` is `--message x`, `--no-veri` is `--no-verify`), short options bundle (`-qF f`, `-Ff`), a value-taking option's value is never an option, and options and pathspecs interleave. Measured 2026-10-07 through dispatch.py, before this: `git commit --fil <file> -- a` with the attribution footer in the file was admitted by block_commit_meta (rc=0) where `--file` is refused (rc=2),
    and `git commit --no-veri -m x` walked past block_git_hook_bypass while git 2.53.0 really did skip the pre-commit hook.

    `flags` lists each boolean (or optional-value) option ON at the end of the parse, the last spelling winning as it does in git (`-n --verify` runs the hooks), in both its spellings: `--no-verify` and `-n`, `--all` and `-a`. `problems` names an ambiguous or unknown option; git refuses that command, and the parse reads on past it.
    """
    from rediacc_hooks import shellscan

    parsed = shellscan.git_commit_args(args)
    flags: list[str] = []
    for name in dict.fromkeys(n for n, _ in parsed.flags):
        short, takes = shellscan.GIT_COMMIT_FLAGS[name]
        if takes is True or not parsed.on(name):
            continue
        flags.append("--" + name)
        if short:
            flags.append("-" + short)
    return CommitArgs(
        parsed.values("message"),
        parsed.values("file"),
        parsed.values("trailer"),
        list(parsed.operands),
        flags,
        tuple(parsed.problems),
    )


def _unwrap(value: str) -> str:
    match = _CAT_HEREDOC.match(value.strip())
    return match.group(2) if match else value


# `-F -` reads the message from stdin; `/dev/stdin` is the same file spelled as a path, and opened from here it would be the HOOK's stdin, never the command's.
STDIN_NAMES = frozenset({"-", "/dev/stdin"})


class Segment(typing.NamedTuple):
    """One target command found by `target_segments`: its own source span, its words after quote removal and prefix stripping, the heredoc and here-string bodies fed to its stdin, and the heredoc bodies inside its own words."""

    text: str
    words: list[str]
    stdin: list[str]
    inner: list[str]


def stdin_bodies(redirs, lexer):
    """The heredoc and here-string bodies a list of `shellscan` redirects feeds to stdin."""
    from rediacc_hooks import shellscan

    for redir in redirs:
        hd = redir.heredoc
        if hd is not None and hd.body_start is not None:
            yield lexer.src[hd.body_start : hd.body_end].removesuffix("\n")
        elif redir.op == "<<<" and redir.target is not None:
            yield shellscan._word_value(redir.target)


def target_segments(cmd: str, is_target: typing.Callable[[list], bool]) -> list[Segment]:
    """A `Segment` for every simple command in `cmd` that `is_target` (given its prefix-stripped `shellscan` words) accepts, found by `shellscan`'s own lexer and parse.

    THE HEREDOC IS SCOPED TO THE COMMAND IT IS ATTACHED TO. Found live 2026-09-26 (#91c4716c) in `block_prose_style_commit`, and again 2026-09-30 (#64c3e990) in `commit_message_text`: reading EVERY heredoc in the payload as the message made a `python3 - <<'EOF' ... EOF` edit chained before a commit into that commit's message. A body counts as stdin only when it sits on the target itself or on a `cat` piped into it (`Segment.stdin`), and the caller still decides whether the target reads stdin at all. `Segment.inner` holds a heredoc whose body sits INSIDE the target's own words, the `-m "$(cat <<'EOF' ... EOF)"` shape. Raises what the lexer raises on an unlexable command.
    """
    from rediacc_hooks import shellscan

    lexer = shellscan._Lexer(cmd)
    out: list[Segment] = []

    # A COMMAND SUBSTITUTION RUNS ITS COMMANDS TOO (#736c233b): `R=$(timeout 5 git commit -m ...)` commits, and `shellscan._Walker.parts` walks it the same way. `part.sub` is not a substring: it is the TOKEN list this same lexer built for the body (`shellscan._Lexer._sub` for `$(...)`, `_nested` for backticks, both over `self.src`), and `_parse` only arranges tokens, so their offsets index `lexer.src` and the segment's span and heredocs stay right (review 63863ef6.2).
    def walk_parts(parts):
        for part in parts:
            if part.sub is not None:
                walk(shellscan._parse(part.sub))
            if part.parts:
                walk_parts(part.parts)

    def walk(items):
        for item in items:
            if item[0] != "pipe":
                continue
            stages = item[1]
            for pos, stage in enumerate(stages):
                if stage[0] in ("sub", "brace"):
                    walk(stage[1])
                    continue
                all_words = [t for t in stage[1] if isinstance(t, shellscan._Word)]
                for word in all_words:
                    walk_parts(word.parts)
                words, _ = shellscan._strip_prefixes(all_words)
                if not words or not is_target(words):
                    continue
                start, end = all_words[0].start, all_words[-1].end
                redirs = [t for t in stage[1] if isinstance(t, shellscan._Redir)]
                stdin = list(stdin_bodies(redirs, lexer))
                upstream = stages[pos - 1] if pos else None
                if upstream is not None and upstream[0] == "cmd":
                    feeder, _ = shellscan._strip_prefixes(
                        [t for t in upstream[1] if isinstance(t, shellscan._Word)]
                    )
                    if feeder and _base(shellscan._word_value(feeder[0])) == "cat":
                        ups = [t for t in upstream[1] if isinstance(t, shellscan._Redir)]
                        stdin.extend(stdin_bodies(ups, lexer))
                inner = [
                    lexer.src[hd.body_start : hd.body_end].removesuffix("\n")
                    for hd in lexer.heredocs
                    if hd.body_start is not None and start <= hd.body_start < end
                ]
                values = [shellscan._word_value(w) for w in words]
                out.append(Segment(lexer.src[start:end], values, stdin, inner))

    walk(shellscan._parse(lexer.tokens()))
    return out


def _is_commit_stage(words: list) -> bool:
    from rediacc_hooks import shellscan

    values = [shellscan._word_value(w) for w in words]
    return _base(values[0]) == "git" and git_split(values[1:])[1] == "commit"


def _stdin_messages(cmd: str, commit) -> list[str]:
    """The heredoc and here-string bodies that feed THIS walked `git commit` run's stdin, [] when none does.

    Each walked commit run is paired, in order, with the next unpaired commit segment carrying the same words, so two commits in one command each get their own body. A commit the segment walk cannot reach (inside an `sh -c` payload, say) gets [], which every caller already reads as opaque.
    """
    try:
        segments = target_segments(cmd, _is_commit_stage)
    except Exception:
        return []
    unpaired = list(segments)
    for run in git_runs(cmd, "commit"):
        want = [run.name, *run.argv]
        match = next((s for s in unpaired if s.words == want), None)
        if match is not None:
            unpaired.remove(match)
        if run is commit:
            return match.stdin if match is not None else []
    want = [commit.name, *commit.argv]
    return next((s.stdin for s in segments if s.words == want), [])


def _message_file_path(commit, base: str, name: str) -> str:
    """Where a walked commit's `-F <name>` sits: absolute, or under the commit's own directory."""
    return os.path.normpath(
        name if name.startswith("/") else os.path.join(run_dir(commit, base), name)
    )


def written_message_files(cmd: str, commit, base: str) -> list[tuple[str, typing.Any]]:
    """`(name, shellscan.Mutator)` for each of THIS walked commit's `-F <file>` messages that `cmd` itself writes, [] when none is.

    A PreToolUse guard runs ONCE, before the first clause, so in `printf 'feat: x' > m && git commit -F m` the file on disk still holds whatever an EARLIER command left there (#9ec22810, and #9888de00 for the three commit-policy guards that read it anyway: `block_commit_on_main` admitted a stale `[hotfix]` message onto `main` for a commit whose real message carried none). Matched two ways: the name as spelled in a redirect or `tee` (`shellscan.writes_file`), and an earlier redirect whose target resolves, from `base`, to the same path as the `-F` name does from the commit's own directory. A `tee`, which `earlier_mutators` does not model, gets a synthetic redirect mutator so the refusal can still name the write.
    """
    from rediacc_hooks import shellscan

    _, _, args = git_split(commit.argv)
    names = [n for n in parse_commit_args(args).files if n and n not in STDIN_NAMES]
    if not names:
        return []
    redirects = shellscan.earlier_mutators(cmd, "git commit", {"redirect"})
    out: list[tuple[str, typing.Any]] = []
    for name in names:
        path = _message_file_path(commit, base, name)
        hits = [
            m
            for m in redirects
            if m.target
            and (
                m.target == name
                or os.path.normpath(
                    m.target if m.target.startswith("/") else os.path.join(base, m.target)
                )
                == path
                or shellscan.may_open(m.target, path)
            )
        ]
        if not hits and shellscan.writes_file(cmd, name):
            hits = [shellscan.Mutator("redirect", "the write to %s" % name, name)]
        out.extend((name, m) for m in hits)
    return out


WRITTEN_MESSAGE = """BLOCKED: nothing in this command ran, including `%(mutator)s`.

Every pre-bash guard runs ONCE, before the first clause. This commit reads its
message from `-F %(name)s`, and `%(mutator)s`, an earlier clause of this same
command, writes that file, so the bytes on disk now are an earlier command's.
%(guard)s judges the message a commit will carry, and cannot see that one.

Run `%(mutator)s` as its own call, then `git commit -F %(name)s`.
"""


def written_message_refusal(cmd: str, commit, base: str, guard: str) -> str:
    """The refusal for a commit whose `-F <file>` message `cmd` itself writes first, "" when none is.

    ONE BEHAVIOUR FOR THE FOUR GUARDS THAT READ A COMMIT MESSAGE (`block_untagged_commit`, `block_commit_on_main`, `block_ci_skip_token`, `block_no_review_ineligible`): REFUSE, naming the writing clause. Failing open instead would let the file's real contents (a `[skip ci]`, a `[no-review]`, a non-hotfix on `main`) through unjudged in a checkout where the git-level twin is not wired (`core.hooksPath` unset), and the refusal costs one extra call: the same message, written first, is then read and judged.
    """
    written = written_message_files(cmd, commit, base)
    if not written:
        return ""
    name, mutator = written[0]
    return WRITTEN_MESSAGE % {"mutator": mutator.label, "name": name, "guard": guard}


def commit_message_text(cmd: str, root: str, run=None, files: bool = True) -> str:
    """The message a `git commit` in `cmd` would write, "" when it cannot be read.

    The three readable shapes `block_untagged_commit` established: `-m`/`--message` values (a `"$(cat <<'EOF' ... EOF)"` wrapper unwrapped), `-F -` (or `-F /dev/stdin`) fed by a heredoc or here-string attached to that commit or on a `cat` piped into it, and `-F <file>` read off disk relative to the command's directory. `--trailer` values are appended as trailer lines, because git writes them into the same message. A piped stdin, an editor session or any other command substitution is opaque, and "" says so. A `-F <file>` that `cmd` itself writes first (`written_message_files`) is never read: its bytes are an earlier command's, and a caller refuses it with `written_message_refusal`. `files=False` skips every `-F <file>` read, for a caller that reads those files itself.
    """
    commits = [run] if run is not None else git_runs(cmd, "commit")
    parts: list[str] = []
    for commit in commits:
        _, _, args = git_split(commit.argv)
        parsed = parse_commit_args(args)
        body = [_unwrap(m) for m in parsed.messages]
        written = {n for n, _ in written_message_files(cmd, commit, root)} if files else set()
        for name in parsed.files:
            if name in STDIN_NAMES:
                body.extend(_stdin_messages(cmd, commit))
                continue
            if not files or name in written:
                continue
            path = pathlib.Path(_message_file_path(commit, root, name))
            try:
                body.append(path.read_text(encoding="utf-8", errors="surrogateescape"))
            except OSError:
                continue
        text = "\n\n".join(b.rstrip("\n") for b in body)
        if parsed.trailers:
            text = text + "\n\n" + "\n".join(parsed.trailers)
        if text.strip():
            parts.append(text)
    return "\n\n".join(parts)


def commit_paths(cmd: str, run=None) -> list[str]:
    """The pathspecs a `git commit` in `cmd` names (after `--`, or bare positionals)."""
    commits = [run] if run is not None else git_runs(cmd, "commit")
    out: list[str] = []
    for commit in commits:
        _, _, args = git_split(commit.argv)
        out.extend(parse_commit_args(args).paths)
    return out


def commit_flags(run) -> list[str]:
    _, _, args = git_split(run.argv)
    return parse_commit_args(args).flags


def staged_paths(repo_root: str, include_worktree: bool = False) -> list[str]:
    """What a pathspec-less commit would take: the index, plus modified tracked files for `-a`."""
    names = (git(["diff", "--cached", "--name-only"], cwd=repo_root) or "").split("\n")
    if include_worktree:
        names += (git(["diff", "--name-only"], cwd=repo_root) or "").split("\n")
    return sorted({n for n in names if n})


def expand_paths(repo_root: str, paths: list[str], cwd: str | None = None) -> list[str]:
    """Pathspecs as repository-relative file paths.

    A directory or a glob becomes the files under it that git knows (tracked, or untracked and not ignored); a plain path stays itself.
    """
    out: list[str] = []
    here = cwd or repo_root
    for spec in paths:
        absolute = spec if spec.startswith("/") else os.path.join(here, spec)
        rel = os.path.relpath(absolute, repo_root)
        if os.path.isdir(absolute) or any(ch in spec for ch in "*?["):
            listed = git(
                ["ls-files", "--cached", "--others", "--exclude-standard", "--", rel],
                cwd=repo_root,
            )
            files = [f for f in (listed or "").split("\n") if f]
            out.extend(files or [rel])
        else:
            out.append(rel)
    return sorted(dict.fromkeys(out))


def judged_paths(run, cmd: str, repo_root: str, base: str) -> list[str]:
    """The files a walked `git commit` would commit: its pathspecs expanded, else the index (plus the worktree under `-a`)."""
    named = commit_paths(cmd, run=run)
    if named:
        return expand_paths(repo_root, named, cwd=run_dir(run, base))
    flags = commit_flags(run)
    return staged_paths(repo_root, include_worktree="-a" in flags or "--all" in flags)


# --------------------------------------------------------------------------- tags and tokens ---------------------------------------------------------------------------


def subject(msg: str) -> str:
    """The first line that is neither blank nor a `#` comment."""
    for line in msg.split("\n"):
        if line.strip() and not line.lstrip().startswith("#"):
            return line.strip()
    return ""


def tags(msg: str) -> set[str]:
    """The bracketed tags in the subject line, lowercased: `{"hotfix", "no-review"}`."""
    return {t.lower() for t in TAG.findall(subject(msg))}


def skip_tokens(msg: str, cfg: dict[str, typing.Any] | None = None) -> list[str]:
    """Every CI skip token in `msg`, case-insensitive, plus the `skip-checks: true` trailer."""
    cfg = cfg or DEFAULTS
    low = msg.lower()
    found = [t for t in cfg.get("skip_tokens", DEFAULTS["skip_tokens"]) if t.lower() in low]
    if SKIP_TRAILER.search(msg):
        found.append("skip-checks: true")
    return found


def _glob_rx(pattern: str) -> re.Pattern:
    out = []
    k = 0
    while k < len(pattern):
        if pattern.startswith("**/", k):
            out.append("(?:.*/)?")
            k += 3
        elif pattern.startswith("**", k):
            out.append(".*")
            k += 2
        elif pattern[k] == "*":
            out.append("[^/]*")
            k += 1
        elif pattern[k] == "?":
            out.append("[^/]")
            k += 1
        else:
            out.append(re.escape(pattern[k]))
            k += 1
    return re.compile("^" + "".join(out) + "$")


def glob_match(path: str, patterns: list[str]) -> bool:
    """`**/` spans any number of directories (none included), `*` and `?` stay inside one."""
    return any(_glob_rx(p).match(path) for p in patterns)


def no_review_eligible(
    paths: list[str], cfg: dict[str, typing.Any] | None = None
) -> tuple[bool, list[str]]:
    """`(eligible, offenders)`: every path matches an eligible glob and no denied one. No paths at all is not eligible, because nothing was shown to be writing."""
    cfg = cfg or DEFAULTS
    allow = cfg.get("no_review_eligible", DEFAULTS["no_review_eligible"])
    deny = cfg.get("no_review_denied", DEFAULTS["no_review_denied"])
    offenders = [p for p in paths if glob_match(p, deny) or not glob_match(p, allow)]
    return bool(paths) and not offenders, offenders


def hotfix_ok(
    msg: str, paths: list[str], cfg: dict[str, typing.Any] | None = None
) -> tuple[bool, str]:
    """Whether a commit is a well-formed `[hotfix]`: `(True, "")` or `(False, reason)`.

    The tag, a `Hotfix-Evidence:` trailer of a known shape (a red main run id or URL, or `ASKED:<ISO minute>`), and at most `hotfix_max_files` paths. The ASKED form is checked for SHAPE here; whether the operator really asked is the transcript's to confirm, not a pure function's.
    """
    cfg = cfg or DEFAULTS
    if "hotfix" not in tags(msg):
        return False, "the subject carries no [hotfix] tag"
    match = HOTFIX_EVIDENCE.search(msg)
    if not match:
        return False, "no `Hotfix-Evidence:` trailer"
    evidence = match.group(1).strip()
    if not (EVIDENCE_RUN.match(evidence) or EVIDENCE_ASKED.match(evidence)):
        return False, (
            "`Hotfix-Evidence: %s` is neither a red main run (id or actions/runs URL) nor "
            "`ASKED:<YYYY-MM-DDTHH:MMZ>`" % evidence
        )
    limit = int(cfg.get("hotfix_max_files", DEFAULTS["hotfix_max_files"]))
    if len(paths) > limit:
        return False, "%d paths, above the hotfix limit of %d" % (len(paths), limit)
    return True, ""


def override(env: typing.Mapping[str, str]) -> bool:
    """The operator's git-level override, `COMMIT_POLICY_OK=1`."""
    return env.get(OVERRIDE_ENV, "") == "1"

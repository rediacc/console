"""Keep a writer inside its lease tree: commit on the detached HEAD, and nothing that moves the tree or leaves it.

WHY. Operator ruling, ASKED:2026-11-04T10:15Z: "Detached, repo tool" and "Lead cherry-picks". A lease shares its refs with the live checkout, so `git switch main` in one is a real switch (`main` is checked out nowhere while the live branch is), and a push from one needs no second branch to publish a commit nobody spot-checked (agent/plans/PLAN-worktree-lease.md, Design 6).

ACTIVE ONLY IN A LEASE. `commit_policy.lease_root` decides, per command, from that command's own `cd` and `-C`: a linked tree below `<main>/.claude/worktrees/<id>`, or a submodule tree inside one. The same commands from the main checkout, an operator's `.worktrees/<MMDD-N>` or a plain repository are not this guard's business. A pin push from those is the `pre-push` hook's refusal.

REFUSED IN A LEASE:

  git push, switch, cherry-pick, rebase, merge, pull, am, worktree <anything>
  git checkout that moves HEAD (a branch, a commit, `-b`, `--detach`, a name git would turn into a branch); a checkout of paths is left to `block_destructive_git_restore`
  git branch that makes, moves, copies or deletes a branch; update-ref; symbolic-ref with a target
  git commit whose committed paths hold a gitlink or anything under `agent/`
  gh pr <anything>; a `gh api` call that writes
  git submodule update, init, sync, absorbgitdirs, deinit, add, set-url; a git config that writes `core.worktree`

`merge`, `pull`, `am`, `update-ref`, `symbolic-ref` and a branch delete are beyond the plan's list: each is the same act by another verb, and a lease's refs are the live checkout's.

THE SHARED SUBMODULE STORE (#fc1415d1, 2026-12-13). A submodule's git dir lives once under the common dir (`.git/modules/<path>`), so its config is the main checkout's too. A writer's `git submodule update --checkout private/account` in a lease rewrote that store's `core.worktree` to the lease path and broke the main checkout's submodule until a hand repair. The verbs that write the store or the superproject's shared config are refused. `status`, `summary` and a bare `git submodule` pass. `foreach` passes only when the command it runs is itself allowed: its string is judged act by act as if typed in the lease (`git submodule foreach 'git submodule update'` and `... 'git config core.worktree /x'` are refused). A `git config` that removes or renames the whole `core` section is a write of `core.worktree` too. A read of `core.worktree` passes, and so does a `git config` that only reads `core.worktree` (one operand, `--get*`, `get`, `--list`) or a transient `git -c core.worktree=...`.

THE GIT-LEVEL TWIN. `pre-commit` and `pre-push` in `.claude/rediacc_hooks/git/` refuse a lease's gitlink and `agent/**` commits and every push, for a subprocess this hook never sees, and refuse a pin push from every repository.

OUT OF REACH, stated: a verb inside an interpreter program or a script. For a commit or a push the git-level twin still answers; the other verbs have no git hook to back them.
"""

import os
import re

from rediacc_hooks import commit_policy, hookio, shellscan
from rediacc_hooks.guards import tables

__getattr__ = tables("block_lease_boundary", "EDGE_CASES", "ENVS", "FIXTURES", "_lease_world")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 67

# The verdict itself. With it gone every act in a lease goes through.
DEFECT = ("if reason:", "if False:")

MESSAGE = (
    "BLOCKED: %%s\n\nLease tree: %%s\n%s\nOperator ruling ASKED:2026-11-04T10:15Z.\n"
) % commit_policy.LEASE_ADVICE

ALWAYS_REFUSED = frozenset(
    ("push", "switch", "cherry-pick", "rebase", "merge", "pull", "am", "worktree")
)
JUDGED = ALWAYS_REFUSED | {
    "checkout",
    "branch",
    "update-ref",
    "symbolic-ref",
    "commit",
    "submodule",
    "config",
}
SUBMODULE_WRITES = frozenset(
    ("update", "init", "sync", "absorbgitdirs", "deinit", "add", "set-url")
)
SHARED_STORE = (
    "the submodule git dir under .git/modules is shared with the main checkout, so this rewrites "
    "its config (core.worktree) for every tree. `./run.sh worktree refresh <id>` seeds the "
    "lease's submodules at their gitlinks."
)
CONFIG_READ_FLAGS = frozenset(
    ("--get", "--get-all", "--get-regexp", "--get-urlmatch", "--list", "-l", "--show-origin")
)
CONFIG_WRITE_FLAGS = frozenset(("--unset", "--unset-all", "--replace-all", "--add", "--edit", "-e"))
SECTION_FLAGS = frozenset(("--remove-section", "--rename-section"))
SECTION_VERBS = frozenset(("remove-section", "rename-section"))
CONFIG_WITH_VALUE = frozenset(
    ("--file", "-f", "--blob", "--type", "--default", "--comment", "--value")
)
PREFILTER = re.compile(r"\b(?:git|gh)\b")


def _checkout_moves(args, repo, here):
    """Would this `git checkout` move HEAD? Paths do not. A lone name that resolves to neither a commit nor a path is one git may turn into a branch, so it counts."""
    parsed = shellscan.git_checkout_args(args)
    if any(parsed.on(name) or parsed.last(name) for name in ("b", "B", "orphan", "detach")):
        return True
    if parsed.last("pathspec-from-file"):
        return False
    if "--" in args and args[args.index("--") + 1 :]:
        return False
    names = [word for word in parsed.operands if word != "--"]
    if len(names) != 1:
        return False
    if commit_policy.git(["rev-parse", "--verify", "-q", names[0] + "^{commit}"], cwd=repo):
        return True
    return not os.path.lexists(os.path.join(here, names[0]))


def _branch_writes(args):
    if commit_policy._branch_creation(args):
        return True
    parsed = shellscan.git_args("branch", args)
    return parsed.on("delete") or parsed.on("D")


def _submodule_verb(args):
    """The `git submodule` subcommand past its own options; "" for the bare form, a status."""
    return next((word for word in args if not word.startswith("-")), "")


def _config_writes_worktree(args):
    """Does this `git config` write `core.worktree`? A read (one operand, `--get*`, `get`, `--list`) does not."""
    operands = []
    k = 0
    while k < len(args):
        word = args[k]
        if word in CONFIG_WITH_VALUE:
            k += 2
            continue
        if not word.startswith("-"):
            operands.append(word)
        k += 1
    flags = {word.split("=", 1)[0] for word in args if word.startswith("-")}
    sections = flags & SECTION_FLAGS or {operands[0]} & SECTION_VERBS if operands else set()
    if sections and any(word.lower() == "core" for word in operands):
        return True
    if not any(word.lower() == "core.worktree" for word in operands):
        return False
    if flags & CONFIG_WRITE_FLAGS:
        return True
    if operands[0] in ("set", "unset", "rename-section", "remove-section", "edit"):
        return True
    if flags & CONFIG_READ_FLAGS or operands[0] in ("get", "list"):
        return False
    return len(operands) > 1


def _foreach_reason(args, repo, here, base):
    """The first refusal among the acts of a `git submodule foreach` command string, judged as if typed in the lease."""
    words = [word for word in args if not word.startswith("-")]
    inner = " ".join(words[1:])
    for run_ in shellscan.every_run(inner):
        if _judged(run_):
            if run_.name.rsplit("/", 1)[-1] == "gh":
                reason = _gh_reason(run_)
            else:
                reason = _git_reason(run_, inner, repo, here, base)
            if reason:
                return "inside `git submodule foreach`: " + reason
    return ""


def _commit_reason(run_, cmd, repo, base):
    named = commit_policy.judged_paths(run_, cmd, repo, base)
    staged = commit_policy.diff_changes(repo, "--cached")
    tree = commit_policy.diff_changes(repo, "HEAD")
    if staged is None or tree is None:
        return "UNCHECKED: `git diff` could not be read here, and an unknown is not a pass."
    changed = staged[0] | tree[0]
    offenders = commit_policy.lease_commit_offenders(
        [path for path in named if path in changed], staged[1] | tree[1]
    )
    if offenders:
        return "this commit holds what only the lead commits: %s." % ", ".join(offenders)
    return ""


def _git_reason(run_, cmd, repo, here, base):
    _, sub, args = commit_policy.git_split(run_.argv)
    if sub in ALWAYS_REFUSED:
        return "`git %s` does not run in a lease." % sub
    if sub == "checkout" and _checkout_moves(args, repo, here):
        return "this `git checkout` moves HEAD, and a lease stays on its detached HEAD."
    if sub == "branch" and _branch_writes(args):
        return "this `git branch` writes a branch, and a lease's refs are the live checkout's."
    if sub == "update-ref":
        return "`git update-ref` writes a ref, and a lease's refs are the live checkout's."
    if sub == "symbolic-ref" and len([word for word in args if not word.startswith("-")]) > 1:
        return "this `git symbolic-ref` moves HEAD, and a lease stays on its detached HEAD."
    if sub == "submodule" and _submodule_verb(args) in SUBMODULE_WRITES:
        return "`git submodule %s` does not run in a lease: %s" % (
            _submodule_verb(args),
            SHARED_STORE,
        )
    if sub == "submodule" and _submodule_verb(args) == "foreach":
        return _foreach_reason(args, repo, here, base)
    if sub == "config" and _config_writes_worktree(args):
        return "a `git config` write of core.worktree does not run in a lease: %s" % SHARED_STORE
    if sub == "commit":
        return _commit_reason(run_, cmd, repo, base)
    return ""


def _gh_reason(run_):
    parsed = shellscan.gh_args(run_.argv)
    if parsed.on("help"):
        return ""
    if parsed.command[:1] == ("pr",):
        return "`gh pr` does not run in a lease: the one PR is the lead's."
    if parsed.command == ("api",) and shellscan.gh_api_method(parsed) != "GET":
        return "a `gh api` call that writes does not run in a lease."
    return ""


def _judged(run_):
    name = run_.name.rsplit("/", 1)[-1]
    if name == "gh":
        return True
    return name == "git" and run_.git_sub in JUDGED


def _verdict(cmd, base):
    """`(reason, lease)` for the first act of `cmd` that a lease refuses, `("", "")` when there is none."""
    runs = [run_ for run_ in shellscan.every_run(cmd) if _judged(run_)]
    if not runs:
        return "", ""
    created = commit_policy.created_dirs(cmd, base)
    for run_ in runs:
        here = commit_policy.effective_dir(run_, base, created)
        lease = commit_policy.lease_root(here)
        if not lease:
            continue
        if run_.name.rsplit("/", 1)[-1] == "gh":
            reason = _gh_reason(run_)
        else:
            reason = _git_reason(run_, cmd, commit_policy.toplevel(here), here, base)
        if reason:
            return reason, lease
    return "", ""


def run(ev):
    cmd = ev.field("tool_input", "command")
    if cmd == "" or not PREFILTER.search(cmd):
        return hookio.ALLOW
    base = ev.field("cwd") or ev.env("CLAUDE_PROJECT_DIR") or os.getcwd()
    reason, lease = _verdict(cmd, base)
    if reason:
        ev.warn_raw(MESSAGE % (reason, lease))
        return hookio.DENY
    return hookio.ALLOW

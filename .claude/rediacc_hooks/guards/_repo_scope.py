"""Which repositories a typed git command acts on, for a pre-bash guard whose rule is about this checkout and its submodules and not about every repository on the machine.

WHY. Guards refused a throwaway `git init` under /tmp as if it were the console (#a8ae93bd, #381462dc, measured 2026-11-11): block_worktree_add the backup-ref restore recipe's linked tree, block_git_empty_commit an empty commit, block_unlinked_commit_author a commit whose author is the scratch repository's own `-c user.email`, and block_blanket_git_add, block_pathspecless_git_commit and block_unproven_bulk_transform their verbs with the event's `cwd` in the scratch repository. Each rule is about rediacc/console: its CI runs, its second checkouts, its GitHub attribution, its shared index. A repository with a git common dir of its own is none of them.

ONE QUESTION, `git_targets`. It answers the directories the judged git runs of a command act on, or None when any part of that answer is unknown, and None is the caller's cue to judge the command as this checkout. `elsewhere` then asks git for each directory's common dir (`common_dir`) and compares it with this checkout's; block_worktree_add keeps its own stricter comparison (a directory naming no repository is a doubt there), in its own file where its own plant reaches it. None for every doubt:

  - a `GIT_*` repository variable (`GIT_REPO_ENV`) named anywhere in the command or present in the hook's own environment, or any `GIT_*` variable but an author or committer identity (`GIT_IDENTITY_ENV`) or a prompt, pager, editor or trace variable (`GIT_NEUTRAL_ENV`) set on a judged run: `GIT_DIR` and its kin move git elsewhere whatever `-C` says;
  - any git run whose verb is a word the walk cannot know (`$v`, a substitution) or an alias the run sets for itself (`-c alias.X=V`, `GIT_CONFIG_KEY_n`);
  - a judged run with any global option before its verb but `-C <dir>` and `-c <key>=<value>` (`--git-dir`, `--work-tree`, an attached `-C<dir>`, `--namespace`), or a `-c alias.*` there;
  - a `cd` or `-C` directory holding an unresolved word or a leading `~`, a relative one with no absolute event `cwd` to anchor it, or one that does not exist and that the same command does not create (`created=True` only);
  - more text matches of the caller's own pattern than judged runs, so a spelling the walk did not turn into a run is never waved through;
  - no judged run at all.
"""

import os
import re
import shlex

from rediacc_hooks import commit_policy, hookio, shellscan
from rediacc_hooks.guards import _git_target

# The repository variables, the identity and neutral variables that are no doubt (`GIT_IDENTITY_ENV`, `GIT_NEUTRAL_ENV`), and the global-option rule live in shellscan, beside `_git_verb_at`, so `commit_policy.scoped_repo`, `run_repo`, `foreign_only` and `shellscan.target_root` read the same set (#f2e3507a: eleven guards scoped by those helpers admitted `GIT_DIR=<this checkout>/.git git -C <scratch>`). Every other `GIT_*` on a run is a doubt: the repository variables, the index and object stores, and `GIT_CONFIG_*`, which can carry an alias or a `core.worktree`.
GIT_REPO_ENV = shellscan.GIT_REPO_ENV
GIT_REPO_ENV_TEXT = shellscan.GIT_REPO_ENV_TEXT
GIT_IDENTITY_ENV = shellscan.GIT_IDENTITY_ENV
GIT_NEUTRAL_ENV = shellscan.GIT_NEUTRAL_ENV
GIT_ALIAS = re.compile(r"^alias\.([^=]+)=(.*)$", re.DOTALL)
GIT_CONFIG_KEY = re.compile(r"^GIT_CONFIG_KEY_(\d+)$")


def unknown_word(word):
    """Does `word` hold a part bash fills in at run time that the walk could not resolve?"""
    return any(mark in word for mark in ("$", "`", "\0"))


def git_aliases(run_, argv, at):
    """`{name: value}` for every alias the git run `run_` sets for itself before its verb at `at`: `-c alias.X=V` (also attached, `-calias.X=V`) and the GIT_CONFIG_KEY_n/VALUE_n pair in its environment."""
    found: dict[str, str] = {}
    k = 0
    while k < at:
        word = argv[k]
        setting = argv[k + 1] if word == "-c" and k + 1 < at else word[2:]
        if word.startswith("-c"):
            m = GIT_ALIAS.match(setting)
            if m:
                found[m.group(1)] = m.group(2)
            k += 2 if word == "-c" else 1
            continue
        k += 1
    env = getattr(run_, "env", None) or {}
    for name, key in env.items():
        m = GIT_CONFIG_KEY.match(name)
        if not m:
            continue
        alias = GIT_ALIAS.match("%s=%s" % (key, env.get("GIT_CONFIG_VALUE_%s" % m.group(1), "")))
        if alias:
            found[alias.group(1)] = alias.group(2)
    return found


common_dir = commit_policy.common_dir


def text_matches(pattern, scan):
    """How many times `pattern` matches the scanned text, record by record: the `expected` a guard whose refusal reads text hands `git_targets`."""
    records, _ = hookio._records(scan)
    return sum(len(list(re.finditer(pattern, record))) for record in records)


_NO_ANCHOR = "/\0"


def _made(directory, created):
    return any(directory == c or directory.startswith(c.rstrip("/") + "/") for c in created)


def run_target(run_, argv, at, base, created=frozenset()):
    """The directory the git run `run_` (verb at `at` of `argv`) acts on, or None when it cannot be known exactly.

    Only `-C <dir>` and `-c <key>=<value>` may precede the verb, and `-c alias.*` may not. The run's persisted `cd` and its `-C` directories compose onto `base`, which is needed only when they leave the path relative. The directory must exist, or be one `created` names (made by the same command before the run).
    """
    # `--git-dir`, `--work-tree`, `--namespace`, an attached `-C<dir>`, `-calias...`: each could move git elsewhere or rename the verb, and none is needed for a scratch repository.
    if shellscan.git_globals_doubt(argv, at):
        return None
    _, where = shellscan._git_verb_at(argv)
    parts = [run_.cwd or "", where]
    if any(unknown_word(p) or p.startswith("~") for p in parts):
        return None
    if not os.path.isabs(os.path.join(*parts)) and not (base and os.path.isabs(base)):
        return None
    # git calls chdir(2) for each `-C`, so a `<link>/..` is the kernel's step (`_git_target.place`); the `cd` is bash's, with a `cd -P` pair kept by the walk (`_git_target.land`).
    start = _git_target.land(base if base and os.path.isabs(base) else "/", run_.cwd or "")
    directory = _git_target.place(start, argv[:at])
    if os.path.isdir(directory) or _made(directory, created):
        return directory
    return None


def git_targets(cmd, base, pick, expected, created=False):
    """The directories every git run of `cmd` that `pick` selects acts on, in order, or None when any part of that is unknown (the module docstring lists each doubt).

    `pick(verb, rest)` answers True to judge the run, False to pass over it, None for a doubt. `expected` is how many runs the caller's own text pattern matched; more matches than judged runs is a doubt. `base` is the event's `cwd`. `created=True` admits a directory the same command makes before the run (`git init <dir>`, `mkdir`), which a caller resolving such a directory to "no repository" must then judge itself.
    """
    if shellscan.git_scope_doubt_text(cmd):
        return None
    made: frozenset[str] = frozenset()
    if created:
        # With no absolute `cwd` a relative `git init x` lands nowhere this reading can name, so it is anchored at a prefix no real path carries and dropped; an absolute one counts either way.
        anchor = base if base and os.path.isabs(base) else _NO_ANCHOR
        made = frozenset(
            d
            for d in shellscan._created_dirs(commit_policy.runs(cmd), anchor)
            if not d.startswith(_NO_ANCHOR)
        )
    targets = []
    for run_ in shellscan.every_run(cmd):
        if run_.name.rsplit("/", 1)[-1] != "git":
            continue
        argv = list(run_.xargv if run_.xargv is not None else run_.argv)
        at, _ = shellscan._git_verb_at(argv)
        if at is None:
            continue
        verb, rest = argv[at], argv[at + 1 :]
        if unknown_word(verb) or git_aliases(run_, argv, at).get(verb) is not None:
            return None
        chosen = pick(verb, rest)
        if chosen is None:
            return None
        if not chosen:
            continue
        if shellscan.git_run_scope_doubt(run_):
            return None
        target = run_target(run_, argv, at, base, made)
        if target is None:
            return None
        targets.append(target)
    if not targets or expected > len(targets):
        return None
    return targets


def placed_top(cmd, base, pick, expected, fallback):
    """The toplevel every git run of `cmd` that `pick` selects acts in, resolved from `base` (the event's `cwd`) the way git resolves it: the run's `cd`, then each `-C` as a chdir(2) (`run_target`). `fallback` on every doubt `git_targets` names and when the runs land in different repositories; "" for a directory that names no repository.

    WHY FROM `base` AND NOT FROM THE ROOT (class sweep of 2026-12-02). `shellscan.target_root(scan, root)` joins a relative `cd`/`-C` onto the project root, so from a `cwd` of `<root>/packages/cli` the push `git -C ../.. push` (this checkout) resolved to the root's grandparent, a directory naming no repository, and block_unverified_push, block_pr_freeze_commit and block_untagged_commit each stood down for a command acting on this checkout.
    """
    targets = git_targets(cmd, base, pick, expected, created=True)
    if targets is None:
        return fallback
    tops = {commit_policy.toplevel(target) for target in targets}
    return tops.pop() if len(tops) == 1 else fallback


def elsewhere(cmd, base, root, pick, expected):
    """Does every git run of `cmd` that `pick` selects act outside this checkout and its submodules? `root` is this checkout's toplevel; the rest is `git_targets`'s, with `created=True`. False on every doubt, so the caller judges the command as this checkout.

    A target outside means one of two things: a repository whose git common dir is neither this checkout's nor under it, or a directory outside `root` naming no repository (git refuses to run there, or the same command `git init`s it first). A directory inside `root` always judges as this checkout, and so does every repository when this checkout's own common dir cannot be read.
    """
    if not root:
        return False
    targets = git_targets(cmd, base, pick, expected, created=True)
    if targets is None:
        return False
    ours = common_dir(root)
    for target in targets:
        # Inside this tree is this checkout, whatever repository the directory holds: a nested independent repo (a gitignored sibling under private/) is still work in this tree, and the guards judge it as ours.
        if commit_policy.is_inside(target, root):
            return False
        common = common_dir(target)
        if common and (not ours or commit_policy.is_inside(common, ours)):
            return False
    return True


def walked_commit_flag(cmd, flag, adjacent=True):
    """Does a `git commit` bash would run in `cmd` set the boolean option `flag` (a long name: "allow-empty", "amend"), read by git's own option parse? A text pattern anchored on `git commit` does not read past `git -C <dir> commit`, `git -c k=v commit` or `git -c alias.ci=commit ci`; the walk places each of them, and an alias the run sets for itself is expanded first (a `!` alias as the command it runs, with the rest of the line appended).

    `adjacent=False` passes over a run spelled `git commit` with nothing between the two words, for a caller whose own text arms already read that spelling everywhere bash runs it (block_git_amend's lifted commands), so its declared defect on those arms still changes an answer.
    """
    for r in commit_policy.git_runs(cmd):
        argv = list(r.argv)
        at, _ = shellscan._git_verb_at(argv)
        if at is None:
            continue
        verb, rest = argv[at], argv[at + 1 :]
        alias = git_aliases(r, argv, at).get(verb)
        if not adjacent and at == 0 and alias is None:
            continue
        if alias and alias.startswith("!"):
            # A shell alias runs its text with the rest appended; that command is read by the same walk, and carries no alias of its own to expand again.
            if walked_commit_flag("%s %s" % (alias[1:], shlex.join(rest)), flag, adjacent):
                return True
            continue
        if alias and alias.split():
            words = alias.split()
            verb, rest = words[0], words[1:] + rest
        if verb == "commit" and shellscan.git_commit_args(rest).on(flag):
            return True
    return False


def verb_is(*verbs):
    """A `pick` for `git_targets` and `elsewhere`: judge every run of one of `verbs`."""
    return lambda verb, _rest: verb in verbs

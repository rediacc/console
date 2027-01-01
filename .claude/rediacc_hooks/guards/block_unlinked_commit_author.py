"""Refuse a `git commit` whose author email GitHub does not link to an account.

WHAT IT COST WHEN NOTHING CHECKED. On 2026-09-03, 30 of 42 commits on branch 0903-1 carried `muhammed@rediacc.com` -- same DISPLAY NAME as the good ones, so `git log` looked uniform, while GitHub rendered them with a bare name, no avatar, no profile link and no contribution credit. The submodules had it too (7 of 9, 2 of 2, 1 of 1). Fixing it took a history rewrite across four
repositories and a force push.

THE CONFIG WAS NOT THE CAUSE, and that decides the whole design. Measured in that checkout: no local user.email at all, and `git config --show-origin --get-all user.email` named exactly one source, the global file, with the CORRECT address.
So those 30 came from an override at commit time -- `-c user.email=`, `--author=`,
GIT_AUTHOR_EMAIL, or a different HOME. A guard that only read `git config` would have watched all 30 go past.

WHY THIS DOES NOT PATTERN-MATCH THE COMMAND TEXT. The author identity is not IN the command; it comes from git's ident resolution. That is why this guard cannot repeat the failure recorded in block_commit_meta.py's header, where a phrase check fired on prose and even on `grep -rn 'co-authored-by' docs/` -- its own audit. A command that merely MENTIONS an address is not a commit and
is never scanned here.

`git var GIT_AUTHOR_IDENT` implements git's entire precedence chain except
`--author=`, so this does not reimplement it. Verified:
    git var GIT_AUTHOR_IDENT                          -> the global address
    git -c user.email=x@y.z var GIT_AUTHOR_IDENT      -> x@y.z
    GIT_AUTHOR_EMAIL=e@e.e git var GIT_AUTHOR_IDENT   -> e@e.e

The allowed set is .ci/config/commit-identity.json, GENERATED from GitHub by `.ci/scripts/quality/check_commit_identity.py --refresh` and never hand-authored. It cannot be used to smuggle a bad address past CI: the CI gate never consults it to PASS a commit -- its verdict is GitHub's own `.author`.

=============================================================================
PORT NOTES
=============================================================================

A NAME COLLISION WORTH STATING. The bash calls its captured environment overrides `ENVS`. In this package `ENVS` is the differential harness's key for the environments a port is judged in, so the local variable is spelled `env_overrides` here. Same value, different name, and the rename is the only thing that changed.

`set -uo pipefail` HAS NO PORT. It makes an unset variable fatal and a pipeline inherit its first failure, both of which are properties of the shell rather than of this guard, and neither has a Python analogue that would change any answer. Recorded rather than dropped, because its absence in a port is the kind of detail a later reader reasonably wonders about.

THE TWO SEDS ARE ONE EXPRESSION LIST APPLIED IN ORDER, which matters for `OVERRIDE`: `sed -nE 's/A/\\1/p; s/B/\\1/p'` runs A over the line, prints if it substituted, and then runs B over WHAT A LEFT. `head -1` after it takes the first line either printed. Written out here rather than collapsed into one regex, because collapsing them would be a different program that happens to
agree on today's inputs.
"""

import json
import os
import pathlib
import re
from typing import Any

from rediacc_hooks import commit_policy, hookio, shellscan
from rediacc_hooks.guards import _git_target, _repo_scope, tables

__getattr__ = tables("block_unlinked_commit_author", "EDGE_CASES")

CHAIN = "pre-bash"
ORDER = 5

# The `--author=` arm is the one whose two corrections this file's header
# records: read from the scan it was invisible, read from the raw command whole it refused its own introducing commit. Dropping it means the override that produced the 2026-09-03 rewrite is not looked at.
DEFECT = ("if override:", "if False:")

COMMIT_AT_COMMAND_POS = hookio.rx(
    r"(^|[;&|(]|\$\(|`)[{S}]*git([{S}]+-[A-Za-z-]+(=[^ ;&|]*|[{S}]+[^ ;&|]+)?)*[{S}]+commit([{S}]|$)"
)

C_FLAG = hookio.rx(r'\-c[{S}]+"?user\.email=[^"{S}]+')
ENV_FLAG = hookio.rx(r"(GIT_AUTHOR_EMAIL|GIT_COMMITTER_EMAIL|EMAIL)=[^{S}]+")
AUTHOR_FLAG = (
    r"\-\-author[= ]+(\"[^\"]*<[^>]+>\"|'[^']*<[^>]+>'|[^"
    + hookio.SPACE
    + r"]+@[^"
    + hookio.SPACE
    + r"]+)"
)
IDENT_EMAIL = re.compile(r".*<([^>]+)>.*")


def _sed_ident(text):
    """`sed -nE 's/.*<([^>]+)>.*/\\1/p'` -- print only the lines that matched."""
    out = []
    records, _ = hookio._records(text)
    for record in records:
        m = IDENT_EMAIL.fullmatch(record)
        if m:
            out.append(m.group(1))
    return hookio._command_substitution(hookio._grep_out(out))


def _resolve(which, target, cflags, env_overrides, replay=None):
    """`env <overrides> git -C <target> <-c flags> var <which>`, then the sed; with a `replay` (`_replays`), `git -C <its directory> <its options> var <which>` in its environment instead.

    A command substitution, so a git failure is an empty answer rather than an error: the caller's next test is `[ -z "$AUTHOR_EMAIL" ]`, which is the "git cannot resolve an author identity" refusal.
    """
    env = dict(os.environ)
    for pair in env_overrides:
        key, _, value = pair.partition("=")
        env[key] = value
    if replay is not None:
        start, options, run_env, _doubt = replay
        env.update(run_env)
        argv = ["git", "-C", start or target, *options]
    else:
        argv = ["git", "-C", target]
        for kv in cflags:
            argv.extend(["-c", kv])
    argv.extend(["var", which])
    try:
        proc = hookio.run(argv, capture_output=True, check=False, env=env)
    except OSError:
        return ""
    return _sed_ident(proc.stdout.decode("utf-8", "surrogateescape"))


# THE OPTIONS A COMMIT'S IDENTITY HANGS ON, replayed to `git var` as the commit spells them (class sweep of the release-guard `-C` fix, 2026-12-02). The text reading below sees only `-c user.email=` in that spelling, so `-c USER.EMAIL=<x>` (git folds the key's case), `-c author.email=<x>`, `-c committer.email=<x>` and `--config-env=user.email=<VAR>` each committed under an unlinked address with rc 0, and a `--git-dir`/`--work-tree` commit had its identity read from this checkout's configuration instead of the repository it names. Every `-C`, `-c`, `--config-env`, `--git-dir` and `--work-tree` is kept in order, both spellings, with `--bare`; the rest (a pager, `--help`, `--exec-path`) cannot change an identity and is dropped. A commit whose place is not known before the command runs is replayed without its `-C` words, and only when its identity is pinned (`_pinned`); otherwise it is refused.
REPLAYED_VALUE = ("-C", "-c", "--config-env", "--git-dir", "--work-tree")
REPLAYED_ATTACHED = ("--config-env=", "--git-dir=", "--work-tree=")
REPLAYED_FLAGS = ("--bare",)


# The variables a commit's identity is read from: every `GIT_*` (an author or committer variable, `GIT_CONFIG_*`, `GIT_DIR`), `EMAIL`, the two that move the global configuration, and each variable a `--config-env` names.
IDENTITY_ENV = ("EMAIL", "HOME", "XDG_CONFIG_HOME")

# THE KEYS AND VARIABLES THAT PIN EACH SIDE OF A COMMIT'S IDENTITY above every repository's own configuration (review 2d6b257d.1). A command-line `-c` outranks a repository's file only for the SAME key: measured with git 2.53.0, `git -c user.email=<a> var GIT_AUTHOR_IDENT` in a repository whose local configuration sets `author.email=<b>` answers `<b>`, so `user.email` pins neither side, and `EMAIL` sits below every key.
AUTHOR_PINS = ("author.email", "GIT_AUTHOR_EMAIL")
COMMITTER_PINS = ("committer.email", "GIT_COMMITTER_EMAIL")


def _pinned(options, run_env, author):
    """Do the commit's own words fix both its author and its committer email, whatever repository it lands in? `options` are its replayed global options, `run_env` the variables assigned on the run whose value is known, `author` its `--author` value ("" when none)."""
    pins = {name for name, value in run_env.items() if value}
    for k, opt in enumerate(options):
        if opt == "-c" and k + 1 < len(options):
            key, eq, value = options[k + 1].partition("=")
            if eq and value:
                pins.add(key.lower())
            continue
        if opt.startswith("--config-env="):
            setting = opt.split("=", 1)[1]
        elif opt == "--config-env" and k + 1 < len(options):
            setting = options[k + 1]
        else:
            continue
        key, eq, var = setting.rpartition("=")
        if eq and run_env.get(var):
            pins.add(key.lower())
    by_author = (
        bool(author) and not _repo_scope.unknown_word(author) and IDENT_EMAIL.fullmatch(author)
    )
    return bool(by_author or pins & set(AUTHOR_PINS)) and bool(pins & set(COMMITTER_PINS))


def _config_env_vars(options):
    """The variables the `--config-env <key>=<VAR>` options of `options` read, both spellings."""
    names = set()
    for k, opt in enumerate(options):
        if opt.startswith("--config-env="):
            setting = opt.split("=", 1)[1]
        elif opt == "--config-env" and k + 1 < len(options):
            setting = options[k + 1]
        else:
            continue
        if "=" in setting:
            names.add(setting.rsplit("=", 1)[1])
    return names


def _replays(cmd, base):
    """`[(directory, options, environment, doubt)]`, one per `git commit` the walk places, for `_resolve`: the directory its `cd` leaves it in (`base` after a `cd` that cannot happen; None when a `cd` or `-C` word is not known before the command runs, and `_resolve` then reads `target`, which answers for the commit only when `_pinned` holds), the identity options of `REPLAYED_VALUE`, the variables assigned on the run, and `doubt`, the first word an identity hangs on that is not known before the command runs ("" when none).

    EACH COMMIT IS READ ON ITS OWN (review e36ce592.1).
    An unknown word in one commit used to send every commit of the command back to the text reading, which does not see `--config-env`, so `git -C "$D" commit -m a; V=<unlinked> git --config-env=user.email=V commit -m b` was admitted. An unknown place now costs only that commit its `-C` (it is read at `target` with its other options) when its identity is pinned, and is a doubt otherwise (review 2d6b257d.1: `git -C "$D" commit` read at `target` admitted a `$D` whose own configuration carries an unlinked address); an unknown identity word (a `-c`, `--config-env`, `--git-dir` or `--work-tree` value, an identity variable's value, or a `--git-dir`/`--work-tree` beside an unknown place) is a doubt the caller refuses."""
    unknown = _repo_scope.unknown_word
    out = []
    for run_ in commit_policy.git_runs(cmd, "commit"):
        argv = run_.xargv if run_.xargv is not None else run_.argv
        globs, _sub, _rest = commit_policy.git_split(argv)
        # The words as the command spells them, for the refusal: an expanded word reads as a placeholder.
        spelled = commit_policy.git_split(run_.argv)[0]
        options = []
        doubt = ""
        place_known = not unknown(run_.cwd or "")
        place_word = "" if place_known else "cd %s" % run_.cwd
        k = 0
        while k < len(globs):
            word = globs[k]
            if word in REPLAYED_VALUE and k + 1 < len(globs):
                value = globs[k + 1]
                if word == "-C":
                    if unknown(value) and place_known:
                        place_known = False
                        place_word = "-C %s" % (
                            spelled[k + 1] if len(spelled) == len(globs) else value
                        )
                elif unknown(value):
                    doubt = doubt or "%s %s" % (word, value)
                options.extend(globs[k : k + 2])
                k += 2
                continue
            if word.startswith(REPLAYED_ATTACHED) or word in REPLAYED_FLAGS:
                if unknown(word):
                    doubt = doubt or word
                options.append(word)
            k += 2 if word in _git_target.VALUE_OPTS else 1
        named = _config_env_vars(options)
        run_env = {}
        for name, value in (run_.env or {}).items():
            if not unknown(value):
                run_env[name] = value
            elif name.startswith("GIT_") or name in IDENTITY_ENV or name in named:
                doubt = doubt or "%s=%s" % (name, value)
        if place_known:
            start = _git_target.land(base, run_.cwd or "")
            out.append((start if os.path.isdir(start) else base, options, run_env, doubt))
            continue
        if any(
            o in ("--git-dir", "--work-tree") or o.startswith(("--git-dir=", "--work-tree="))
            for o in options
        ):
            doubt = (
                doubt
                or "a --git-dir or --work-tree beside a directory not known before the command runs"
            )
        author = shellscan.git_commit_args(commit_policy.git_split(argv)[2]).last("author") or ""
        if not _pinned(options, run_env, author):
            doubt = doubt or (
                "%s, a directory whose own configuration git reads the identity from, while the "
                "author and committer emails are not both pinned on the command line" % place_word
            )
        kept = []
        j = 0
        while j < len(options):
            if options[j] == "-C":
                j += 2
                continue
            kept.append(options[j])
            j += 1
        out.append((None, kept, run_env, doubt))
    return out


def _author_email(record):
    """The email of one `--author=<value>` record ("" when it names none): the `<...>` of an ident, else a bare `x@y` after the `=` or a space."""
    m = IDENT_EMAIL.fullmatch(record)
    if m:
        return m.group(1)
    m = re.fullmatch(r".*[= ]+([^ \"'<]+@[^ \"'>]+)$", record)
    return m.group(1) if m else ""


def _allowed(email, identity):
    """The jq filter, spelled out.

    `[ .identities[] | .emails[], "\\(.id)+\\(.login)@users.noreply.github.com",
       "\\(.login)@users.noreply.github.com" ] | index($e) != null`

    The two synthesised addresses are GitHub's noreply forms, which attribute correctly and are therefore allowed without appearing in `emails`.
    """
    pool = []
    identities = identity.get("identities") if isinstance(identity, dict) else None
    for entry in identities if isinstance(identities, list) else []:
        if not isinstance(entry, dict):
            continue
        emails = entry.get("emails")
        if isinstance(emails, list):
            pool.extend(emails)
        pool.append("%s+%s@users.noreply.github.com" % (entry.get("id"), entry.get("login")))
        pool.append("%s@users.noreply.github.com" % entry.get("login"))
    return email in pool


def _elsewhere(ev, cmd, scan, root):
    """Does every `git commit` in `cmd` land outside this checkout and its submodules? False on any doubt (`_repo_scope.elsewhere`), and the commit is then judged here."""
    expected = _repo_scope.text_matches(COMMIT_AT_COMMAND_POS, scan)
    return _repo_scope.elsewhere(
        cmd, ev.field("cwd") or None, root, _repo_scope.verb_is("commit"), expected
    )


def run(ev):
    state = shellscan.hook_init(ev.payload)
    if state is None:
        return hookio.ALLOW
    cmd, scan = state

    # Is this a commit at all? Command position, so prose about committing is not. Deliberately NOT `git tag` and NOT `gh pr create`: a tag writes a tagger and a PR body has no author email, so widening here would only invite false positives.
    # The walk is asked too: a global option spelled `--opt=value` (`git --git-dir=<dir> commit`) is not a shape COMMIT_AT_COMMAND_POS reads past, and the walk places that commit all the same.
    if not (hookio.grep_q(COMMIT_AT_COMMAND_POS, scan) or commit_policy.git_runs(cmd, "commit")):
        return hookio.ALLOW

    root = ev.env("CLAUDE_PROJECT_DIR") or hookio.git_out(["rev-parse", "--show-toplevel"])
    if root == "":
        # FAIL CLOSED, matching the identity-file-unreadable branch two lines below.
        # By this point COMMIT_AT_COMMAND_POS has already matched, so this genuinely IS an attempted git commit -- there is no "not a repo, nothing to check" reading left. Reproduced live 2026-09-23: a test harness override of GIT_CONFIG_GLOBAL that lacked a `safe.directory` entry made `git rev-parse --show-toplevel` fail (dubious ownership), root came back empty, and this
        # guard silently disabled the whole identity check rather than refusing a commit it could not verify.
        ev.warn(
            "BLOCKED: could not resolve which repository this commit targets, so its author "
            "cannot be checked against a linked identity."
        )
        ev.warn("")
        ev.warn("CLAUDE_PROJECT_DIR is unset and `git rev-parse --show-toplevel` failed --")
        ev.warn("a git config problem (e.g. a missing `safe.directory` entry), not evidence")
        ev.warn("this command is harmless.")
        return hookio.DENY

    # WHICH REPO IS JUDGED, and this deliberately DIFFERS from block_untagged_commit.py. That guard exits on ANY foreign root because epics are console's business alone. Three submodules carried this exact defect, so a commit into one of them IS in scope here; only a repository outside this tree is somebody else's identity policy (`_elsewhere`, #381462dc). Past that test the commit is judged here, so a
    # target outside the root is no longer let through by its path alone: `GIT_DIR=<this checkout>/.git git -C <scratch> commit` was (measured 2026-11-11, rc 0), and `_elsewhere` reads that `GIT_DIR` as a doubt.
    if _elsewhere(ev, cmd, scan, root):
        return hookio.ALLOW
    # The directory the identity is read in when a commit's own place is unknown, and the one the refusal's origins come from: each commit's `cd` and `-C` composed onto the tool call's `cwd` (`_repo_scope.placed_top`). Resolved from the root instead, `cd ../.. && git commit` typed in `<root>/packages/cli` read the root's grandparent, which names no repository, so the refusal named no origin for the address (class sweep of 2026-12-02).
    _cwd = ev.field("cwd")
    expected = _repo_scope.text_matches(COMMIT_AT_COMMAND_POS, scan)
    target = (
        _repo_scope.placed_top(
            cmd,
            _cwd if _cwd and os.path.isabs(_cwd) else root,
            _repo_scope.verb_is("commit"),
            expected,
            root,
        )
        or root
    )

    identity_file = ev.env("COMMIT_IDENTITY_FILE") or "%s/.ci/config/commit-identity.json" % root
    if not os.access(identity_file, os.R_OK):
        ev.warn(
            "BLOCKED: cannot read %s, so this commit's author cannot be checked." % identity_file
        )
        ev.warn("")
        ev.warn("It is a tracked file; inside this tree its absence means a broken checkout.")
        ev.warn("Regenerate it from GitHub:")
        ev.warn("    .ci/scripts/quality/check_commit_identity.py --refresh")
        return hookio.DENY

    # Collect overrides from the region BEFORE the `commit` verb. Structural, because git requires `-c` there, and it keeps a `-m` message body out of the parse.
    # `${CMD%%commit*}` is the SHORTEST prefix, so a later `commit` inside a
    # message cannot widen the region.
    pre = cmd.split("commit", 1)[0] if "commit" in cmd else cmd
    cflags = [
        hookio.sed_sub(hookio.rx(r'^-c[{S}]+"?'), "", match).rstrip("\n")
        for match in hookio.grep_o(C_FLAG, pre)
    ]
    cflags = [kv for kv in cflags if kv != ""]
    env_overrides = [kv for kv in hookio.grep_o(ENV_FLAG, pre) if kv != ""]

    # One identity pair per walked commit, each asked of git as that commit runs (`_replays`); the text reading answers when the walk places none.
    replays = _replays(cmd, ev.field("cwd") or root) or [None]
    doubts = [replay[3] for replay in replays if replay is not None and replay[3]]
    if doubts:
        ev.warn(
            "BLOCKED: a commit's author identity cannot be read before the command runs: `%s`."
            % doubts[0]
        )
        ev.warn("")
        ev.warn("git resolves the identity from that word at run time, so this guard cannot")
        ev.warn("check it against a linked address. Spell the value out on the command line,")
        ev.warn("or pin both sides: -c author.email=<linked> -c committer.email=<linked>.")
        return hookio.DENY
    # --author= wins for the author field, and getting at it took two corrections.
    #
    # It must be read from the RAW command, not the scan: git's form is
    # `--author="Name <a@b>"`, and the scan strips quoted spans, so the value was gone
    # before the match ran -- leaving `--author=` with nothing after it, and the guard
    # permitting the exact override it exists to catch.
    #
    # But reading the raw command whole was ALSO wrong, and this file's own first commit
    # proved it: the message explaining `--author=` contained the string, so the guard
    # refused the commit that introduced it. That is precisely the failure recorded in block_commit_meta.py's header, where a phrase check blocked its own audit -- and "accept the false positive, it is loud" was the wrong call. A guard that cannot be described in a commit message is a guard people route around.
    #
    # So the MESSAGE VALUE is removed first, then `--author` is looked for in what is left. git takes the message as the argument to -m/--message, so a mention inside it is prose by construction, while a real `--author` sits outside it.
    deauthored = cmd
    deauthored = hookio.sed_sub(r'(-m|--message)[= ]+"[^"]*"', r"\1 MSG", deauthored)
    deauthored = hookio.sed_sub(r"(-m|--message)[= ]+'[^']*'", r"\1 MSG", deauthored)
    deauthored = hookio.sed_sub(hookio.rx(r"(-F|--file)[= ]+[^{S}]+"), r"\1 FILE", deauthored)
    # Each walked commit's own `--author`, read by git's parse-options (`shellscan.git_commit_args`, #e8be3092): `--auth=<ident>` is `--author` by unique prefix (git 2.53.0 committed with it), and a `-m` value is never an option, so the prose case above needs no stripping here. The text match stays for a command whose walk places no commit.
    # ONE OVERRIDE PER COMMIT (2026-12-09). The first commit's `--author` used to stand in for every commit's author, so `git commit --author=<linked> -m a && git -C <repo> -c committer.email=<linked> commit -m b` admitted b's unlinked author from <repo>'s configuration. `_replays` yields one entry per walked commit, in the order `git_runs` walks them, so the two lists pair up by position. A commit carrying its own `--author` asks git for its committer only: the author answer would be discarded unread.
    commits = commit_policy.git_runs(cmd, "commit")
    if commits:
        args = [shellscan.git_commit_args(commit_policy.git_split(r.argv)[2]) for r in commits]
        overrides = [_author_email("--author=%s" % (a.last("author") or "")) for a in args]
    else:
        # No walked commit: `replays` is `[None]`, one text-read commit.
        overrides = [_author_email(r) for r in hookio.grep_o(AUTHOR_FLAG, deauthored)[:1]] or [""]
    pairs: list[list[Any]] = []
    for replay, override in zip(replays, overrides, strict=True):
        committer = _resolve("GIT_COMMITTER_IDENT", target, cflags, env_overrides, replay)
        if override:
            pairs.append([override, committer, True])
            continue
        author = _resolve("GIT_AUTHOR_IDENT", target, cflags, env_overrides, replay)
        pairs.append([author, committer, False])

    if any(pair[0] == "" for pair in pairs):
        ev.warn("BLOCKED: git cannot resolve an author identity for this commit.")
        ev.warn("")
        ev.warn("It would be attributed to a guessed user@hostname, which is the same defect")
        ev.warn("in a worse costume. Set one:")
        ev.warn('    git config --global user.name  "Your Name"')
        ev.warn('    git config --global user.email "you@example.com"')
        return hookio.DENY

    try:
        identity = json.loads(pathlib.Path(identity_file).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        # `jq -e ... >/dev/null 2>&1` on an unreadable or malformed file exits non-zero, which the bash reads as "not allowed".
        identity = None

    for field, email in (
        (field, pair[k]) for pair in pairs for k, field in enumerate(("author", "committer"))
    ):
        if email == "":
            continue
        # Bot addresses attribute on GitHub and are never this guard's business. NOT hookio.case_glob: its `_glob_to_re` reads a bracketed literal like `[bot]` as a character class, so `*[bot]@users.noreply.github.com` never matches the literal string it names. The oracle avoids this because a quoted `case` pattern has no bracket semantics -- `*'[bot]@users.noreply.github.com'`
        # is a plain suffix there. Found live: private/renet's local git identity was left set to a bot address by tag-submodules.sh, and this guard refused a normal commit there as a result.
        if email.endswith("[bot]@users.noreply.github.com"):
            continue
        if _allowed(email, identity if isinstance(identity, dict) else {}):
            continue

        ev.warn("BLOCKED: the %s email <%s> is not linked to a GitHub account." % (field, email))
        ev.warn("")
        ev.warn("GitHub renders such commits with a bare name: no avatar, no profile link,")
        ev.warn("no contribution credit. On 2026-09-03 this cost a history rewrite across")
        ev.warn("four repositories after 30 commits landed that way unnoticed.")
        ev.warn("")
        ev.warn("Where it came from:")
        origins = hookio.git_out(
            ["-C", target, "config", "--show-origin", "--get-all", "user.email"]
        )
        # NO ORIGINS MEANS NO LINE AT ALL, and the `else " \n"` that used to be here emitted an indented blank one. The twin is a PIPELINE -- `git ... | sed 's/^/ /'` (block-unlinked-commit-author.sh:152) -- and sed given no input writes no output, so bash prints nothing whatsoever.
        #
        # It took a CI runner to see it. `git config --get-all user.email` is empty only where no identity is configured at any scope; every developer machine here has a global one, so the two sides agreed locally and diverged by one blank line in run 34970782616, taking three `block_unlinked_commit_author` cases of test_guards_differential.py with it.
        if origins:
            ev.warn_raw(hookio.sed_sub(r"^", "    ", hookio._printf_line(origins)))
        if cflags:
            ev.warn("    -c on your command line: %s" % " ".join("-c %s" % kv for kv in cflags))
        if env_overrides:
            ev.warn("    environment: %s" % " ".join(env_overrides))
        if any(pair[2] for pair in pairs):
            ev.warn("    --author= on your command line")
        ev.warn("")
        ev.warn("Allowed (from %s):" % identity_file)
        for entry in (identity or {}).get("identities", []) if isinstance(identity, dict) else []:
            for one in entry.get("emails", []) if isinstance(entry, dict) else []:
                ev.warn("    %s" % one)
        ev.warn("")
        ev.warn("Fix: use a linked address, or add this one at")
        ev.warn("https://github.com/settings/emails and re-run --refresh.")
        return hookio.DENY

    return hookio.ALLOW

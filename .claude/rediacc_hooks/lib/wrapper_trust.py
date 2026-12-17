"""The memory-cap guard's wrapper-trust reading, moved out of `guards/block_uncapped_heavy_run.py` to bring that guard back under its line budget: which tree a command runs in, and whether every `lease_weight.py` launch names this tree's own tracked wrapper (review 4361b4ef.2, #97191955, PR-TASK 9f92c43e)."""

import os
import re

from rediacc_hooks import shellscan

WRAPPER = os.path.join(".ci", "rediacc_ci", "dev", "lease_weight.py")


def tree_root(directory, fallback):
    """The checkout holding `directory` whose wrapper exists (the nearest parent with WRAPPER), else the nearest parent with a `.git`, else `fallback`.

    A submodule's root holds a `.git` but no `.ci`, so stopping at the first `.git` pasted a wrapper path that does not exist (2026-12-10, from private/account/web).
    """
    here = os.path.abspath(directory)
    first_git = None
    while True:
        if os.path.exists(os.path.join(here, WRAPPER)):
            return here
        if first_git is None and os.path.exists(os.path.join(here, ".git")):
            first_git = here
        parent = os.path.dirname(here)
        if parent == here:
            return first_git or fallback
        here = parent


def where(one, cwd):
    return os.path.join(cwd, one.cwd) if getattr(one, "cwd", None) else cwd


# A wrapper script word whose root is one shell variable (`$L/.ci/...`, `${L}/.ci/...`), the shape a lease path kept in a variable takes (2026-12-17, PR-TASK 9f92c43e).
_VAR_ROOTED = re.compile(r"^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/(.*)$")


def _script_path(script, shell_vars, env):
    """The wrapper script word as bash hands it over, or "" when its root cannot be resolved to a path the guard can judge.

    The walk keeps the script word as typed, so `$L/.ci/rediacc_ci/dev/lease_weight.py` was resolved as a literal `$L` directory and refused while the same path spelled out passed. A root variable the command itself gives a literal value (`L=/x; ...`) is expanded and then judged like any path, so a variable naming a planted copy is still refused. A root the command never gives a value (`$CLAUDE_PROJECT_DIR`, or a name it exports bare) is the session's own variable, read from the hook's environment `env` and never from the command, then judged the same way. Everything else fails closed (review 2db26722.1): a root from a substitution (`L=$(echo /tmp/planted)`), a name the hook's environment does not hold, an unset name, and any word with a `$` left in its tail. A word that is not trusted voids the exemption, so the run is judged as an uncapped heavy run and the refusal names the literal form.
    """
    m = _VAR_ROOTED.match(script)
    if not m:
        return script if "$" not in script else ""
    name, rest = m.group(1) or m.group(2), m.group(3)
    if "$" in rest:
        return ""
    value = shell_vars.get(name, (shellscan._INHERITED, None))[0]
    if value == shellscan._INHERITED:
        value = env(name, "") or ""
    if not isinstance(value, str) or not value:
        return ""
    if shellscan._UNRESOLVED in value or "$" in value or "`" in value:
        return ""
    return os.path.join(value, rest)


def wrappers_trusted(runs, cwd, env):
    """True unless some run launches a `lease_weight.py` that is not its tree's own wrapper file.

    shellscan knows the wrapper by its path suffix alone, so `/tmp/x/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest` was a capped launch to it (the residue of review 4361b4ef.2). The script a launcher run names, resolved from that run's cwd with links followed, must be `tree_root(cwd)/WRAPPER`; one that is not voids the exemption for the whole command, since `via` does not say which wrapper a nested run sits under.

    That file must also be tracked and unchanged (`shellscan._tracked_unchanged`, the test `block_worktree_add._repo_lease_weight` applies, #97191955): an edited or untracked copy at the wrapper's own path caps nothing it was not written to cap.
    """
    for one in runs:
        found = shellscan._lease_weight_start(one.name, list(one.argv))
        if found is None:
            continue
        script = one.name if shellscan._is_lease_weight(one.name) else one.argv[0]
        at = where(one, cwd)
        own = os.path.join(tree_root(at, at), WRAPPER)
        path = _script_path(script, getattr(one, "vars", None) or {}, env)
        if path == "":
            return False
        if os.path.realpath(os.path.join(at, path)) != os.path.realpath(own):
            return False
        try:
            if not shellscan._tracked_unchanged(own):
                return False
        except OSError:
            return False
    return True

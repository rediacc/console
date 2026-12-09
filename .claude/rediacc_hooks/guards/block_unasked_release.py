"""Refuse a stable CLI release from agent Bash unless the operator asked for it, refuse the raw publish verbs a release is made of, and leave the shared Worker deploys free (a real `--company` Worker run asks).

WHY. agent/plans/PLAN-local-release.md moves the edge release to one local entry, `npm run release:local -- --channel edge [--dry-run]` (`rediacc_ci.release.local`, box W2-B). The operator ruling of 2026-10-27T09:45Z sets the line this guard (box W2-C) holds: "EU/ASIA/US stable should be asked! They're CI/CD only. BUT edge and bench could be released via agent or with CI/CD." agent/plans/PLAN-product-domain-rename.md then retires the stable Worker set (box W7): the edge and stable pairs become one shared Worker set per region, which the session deploys without asking. So:

  1. EVERY SHARED WORKER DEPLOY IS FREE, with no question (the one exception is a Worker module run naming `--company` without `--company-bench`, which rule 4 asks for). PLAN-product-domain-rename (box W7) collapses the stable and edge Worker pairs into one shared set per region (`account-<r>`, `proxy-<r>`, `www`, plus bench), and its operator ruling 4 of 2026-11-05 lets the session deploy them without asking, so no stable Worker remains: `npm run release:local -- --channel edge` (with or without `--dry-run`; a `--branch-release` run is rule 2's), and every run of the Worker modules (`deploy_account`, `deploy_proxy`, `console_executor`, `account_secrets_local`, `deploy_www`, `deploy_bench`, `set_account_worker_secrets`, `set_www_worker_secrets`) whatever shared target it names, and `wrangler deploy|rollback|publish|versions deploy` on a shared region Worker's `wrangler.<region>.toml` (the region ids read from `regions.json` at the project root) kept in `workers/account` or `workers/proxy`, or named bare so it resolves in the working directory.
  2. THE CLI'S STABLE CHANNEL, AND A BRANCH RELEASE, NEED A PROVEN ASK: `release:local --channel edge --workers-only --branch-release` without `--dry-run` (it deploys a pushed branch head, not origin/main, to the shared Workers that serve public eu/us/asia; operator ruling ASKED:2026-11-13T05:02Z; its dry run reads no secret and writes nothing, so it stays free), the promote verbs (`promote_r2_to_stable`, its hotfix twin, `promote_docker_to_stable_hotfix`, `mark_production`), a dispatch of the stable promotion workflow `.github/workflows/cd-release-stable.yml` (agent/plans/PLAN-retire-nightlies-and-mentions.md D4, box G2: `gh workflow run` naming its file, its `name:` in any case, or a numeric id no offline read can resolve, and `gh api .../actions/workflows/<file|id>/dispatches`; free only with an inline dry-run field reading exactly `true`, `-f dry_run=true` or `inputs[dry_run]=true`, while `--json` and `--input` carry the inputs where the guard cannot read them and so ask), and a `wrangler deploy|rollback` on a config that is neither a shared region Worker's nor a bench or preview one (`wrangler.toml` of `workers/mta-sts`, `workers/ops-health` or `workers/www` raw, `wrangler.dev.toml`). Each is admitted only when the command carries `RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z` and that minute matches an AskUserQuestion answer in the payload's transcript within 300 s. The proof is `wl_checks._asked_in_transcript`, imported, the same check `block_vm_unverified_push` and `block_backup_unverified_push` use.
  3. `release:local --channel stable` NEEDS A PROVEN ASK, dry run included: stable is the CLI channel the Enterprise company Workers ride through rings (PLAN-enterprise-isolation ruling 12). The operator's answer to Q1 of agent/plans/PLAN-retire-nightlies-and-mentions.md (2026-11-16, "also allow release:local for stable", box S7) lifted the 2026-10-27 outright refusal, so the entry promotes edge to stable beside the cd-release-stable.yml dispatch, and every run of it, the dry run too, is admitted only with the rule 2 proof (the entry itself refuses a stable run whose environment carries no `RELEASE_ASKED=ASKED:<minute>Z`). A run of the entry naming no channel is refused, and each launcher is told its own reason: npm hands the script only the words after `--` (`npm run release:local --channel edge` reaches the script with no channel at all), while `python3 -m rediacc_ci.release.local` sees every word and simply names none.
  4. AN ENTERPRISE COMPANY'S RELEASE NEEDS A PROVEN ASK, because company Workers carry the stable channel (agent/plans/PLAN-enterprise-isolation.md box K2): the ring runner `python3 -m rediacc_ci.release.rings_run`, spelled also `./run.sh enterprise release` and `python3 -m rediacc_ci enterprise release`, is admitted freely with `--bench` (fake companies on bench), `--dry-run` or `--help`, and otherwise only with a proven RELEASE_ASKED. A Worker module run naming `--company` without `--company-bench` deploys one real company's Worker outside the runner, so it needs the same ask; the shared Worker sets of rule 1 stay free.
  5. THE RAW PUBLISH VERBS STAY REFUSED, with no escape: `gh release create|upload|edit|delete`, a `git push` of a `v*` tag (`refs/tags/v*`, `--tags`, `--mirror`, and `--follow-tags` on any push but the GitLab mirror push of `main`), `docker push` (and `image push`, `manifest push`, `compose push|publish`, `compose build --push`), a `docker build`/`buildx build` with `--push` or a registry output (`-o` attached or bundled too), `docker buildx imagetools create`, `wrangler pages deploy|publish`, a `wrangler deploy|rollback|publish|versions deploy` on a bench or preview config (judged on the config's file name, never the directories above it; `deploy_bench` and `deploy_proxy --target bench` are its path), and `-m` on the release entry's own steps (`upload_to_r2`, `upload_repos_to_r2`, `write_release_sentinel`, `create_github_release`, `tag_submodules`, `update_homebrew_tap`), which the entry runs in order with its gates and record.

A SHELL-WRITE TWIN rides the same module: an agent write under `.ci/cache/release/` (a redirect, `tee`, `sed -i`, a copy or move onto it, `rm`, `mkdir`, `touch`, `chmod`, a mutating `git` inside the release clone, an interpreter program writing there) is refused. Decision 1 of the plan judges cleanliness on a fresh clone of HEAD at `.ci/cache/release/<tree>/`; a clone a session can edit by hand proves nothing. Only the entry and its gates module write there. The Edit and Write tools are NOT judged here: that half is a pre-edit guard this module cannot be (one module, one chain).

A `--help`/`-h` on a publish module passes, as does `--help` on a `wrangler`, `gh` or `docker` publish verb, and so does `--dry-run` on one whose own source declares `--dry-run` (a module that does not would reject the flag or, read with `parse_known_args`, ignore it and publish; the source is what says which). `set_preview_worker_secrets` is not judged: a preview Worker is never stable.

WRAPPERS ARE UNWRAPPED. `./run.sh devbox exec -- ...`, `bws_env exec ... -- ...` and `docker exec <container> ...` hand their tail to another process, so the tail is judged as a command of its own with the outer environment carried in. `npm run <script>` is judged by the script's own text from the package.json of each directory it runs in (`--prefix`, `cd`, or each workspace `-w` names by path or package name, every one under `--workspaces`), because `workers/mta-sts`'s `npm run deploy` is a `wrangler deploy` that names no publish verb on the command line.

WHAT IT DOES NOT SEE: a publish verb assembled at run time, `gh api` POSTs to the releases endpoint, a workflow dispatch sent by `curl` or through a gh alias, a path into `.ci/cache/release/` spelled through a glob or a symlink the word does not resolve through, and a program that builds the path from parts. The release record and the R2 sentinel are what a release leaves behind, so a release this guard missed is still visible after the fact.

ORDER 61, ahead of `block_vm_unverified_push` (62) and `block_backup_unverified_push` (63). Both write a ledger line once they admit an escaped push, on the claim that every refusing guard ran first; with this guard behind them a command that escapes a push AND runs a refused publish verb left a ledger line for a push that never ran.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); it is judged by `test-block_unasked_release.py` beside it, which also plants DEFECT and every MUTANT.
"""

import glob
import json
import os
import re
import shlex

from rediacc_hooks import commit_policy, hookio, plan_gate, shellscan, syspath
from rediacc_hooks.guards import _git_target, tables
from rediacc_hooks.guards.block_host_toolchain_run import _python_target

__getattr__ = tables("block_unasked_release", "EDGE_CASES", "_ASK", "_PY")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 61

# Planted, no finding is ever refused: every publish verb, every unproven ASKED and every write into the release clone passes.
DEFECT = ("    if refusals:\n", "    if False:\n")
# The further mutants the own suite plants; each must flip at least one named refusal to allowed.
MUTANTS = {
    "asked-always-true": (
        "return bool(wl_checks._asked_in_transcript(value, transcript))",
        "return True",
    ),
    "channel-before-separator": (
        '    tail = args[args.index("--") + 1 :] if "--" in args else []\n    return _option(tail',
        "    tail = args\n    return _option(tail",
    ),
    "any-channel-admitted": ('    if channel == "edge":\n', "    if True:\n"),
    "stable-entry-free": (
        'return "ask", STABLE_CHANNEL_WHAT, ""',
        'return "", STABLE_CHANNEL_WHAT, ""',
    ),
    "branch-release-free": (
        'return "ask", BRANCH_RELEASE_WHAT, ""',
        'return "", BRANCH_RELEASE_WHAT, ""',
    ),
    "branch-release-dry-run-ignored": (
        "and DRY_RUN_FLAG not in words",
        "and True",
    ),
    "unshared-config-unasked": (
        'return "ask", "wrangler %s on %s (no shared',
        'return "", "wrangler %s on %s (no shared',
    ),
    "region-config-asked": (
        '        return "", "", ""\n    return "ask", "wrangler',
        '        return "ask", "region", ""\n    return "ask", "wrangler',
    ),
    "region-list-ignored": (
        'if name in ["wrangler.%s.toml" % r for r in _region_ids(root)] and',
        'if name.startswith("wrangler.") and name.endswith(".toml") and',
    ),
    "region-dir-ignored": (
        "and _shared_config_dir(config):",
        "and True:",
    ),
    "worker-module-asked": (
        "        return _company_verdict(module, rest)\n",
        '        return "ask", module, ""\n',
    ),
    "rings-bench-asked": (
        '    if _bool_on(rest, "--bench"):\n        return "", "", ""\n',
        '    if False:\n        return "", "", ""\n',
    ),
    "rings-real-free": (
        'return "ask", "%s (a real Enterprise company\'s release)"',
        'return "", "%s (a real Enterprise company\'s release)"',
    ),
    "company-worker-free": (
        'return "ask", "python3 -m %s --company (a real',
        'return "", "python3 -m %s --company (a real',
    ),
    "company-bench-ignored": (
        'and not _bool_on(head, "--company-bench")',
        "and True",
    ),
    "interpreter-run-sh-ignored": (
        '    if name in ("sh", "bash", "zsh", "dash"):\n',
        "    if False:\n",
    ),
    "run-sh-enterprise-ignored": (
        'if name == "run.sh" and args[:2] == RINGS_VERB:',
        "if False:",
    ),
    "package-enterprise-ignored": (
        "if package and _module_args(run)[:2] == RINGS_VERB:",
        "if False:",
    ),
    "tag-push-ignored": ("    return _TAG_REF.match(ref) is not None", "    return False"),
    "release-dir-ignored": (
        "    if not word:\n        return False",
        "    if True:\n        return False",
    ),
    "bind-verb-unwrapped": (
        "    if _module(run, where) == RELEASE_MODULE:\n        # `_bind",
        "    if False:\n        # `_bind",
    ),
    "module-no-channel-says-npm": (
        "NO_CHANNEL_REFUSAL if npm else NO_CHANNEL_MODULE_REFUSAL",
        "NO_CHANNEL_REFUSAL",
    ),
    "config-path-judged-whole": (
        'if _MODULE_CONFIG.search(name):\n        return (\n            "refuse",',
        'if re.search(r"bench|preview", config.lower()):\n        return (\n            "refuse",',
    ),
    "follow-tags-ignored": (
        'if parsed.on("follow-tags") and not _mirror_push(parsed.operands):',
        "if False:",
    ),
    "workspace-name-ignored": ("elif value in spaces:", "elif False:"),
    "short-output-ignored": (
        'outputs = [_option(args, "--output"), *_short_values(args, "o")]',
        'outputs = [_option(args, "--output"), _option(args, "-o")]',
    ),
    "compose-push-ignored": ("    if verb in COMPOSE_PUSH_VERBS:\n", "    if False:\n"),
    "pages-ignored": ('if sub == "pages" and', 'if False and sub == "pages" and'),
    "help-taken-as-value": (
        'if not (before.startswith("-") and len(before) > 1 and "=" not in before):',
        "if True:",
    ),
    "help-undeclared": (
        '_asks_help(rest, ("--help", "-h")) and _declares_help(root, module)',
        '_asks_help(rest, ("--help", "-h"))',
    ),
    "stable-dispatch-free": (
        '    return "ask", STABLE_DISPATCH_WHAT % selector, ""',
        '    return "", STABLE_DISPATCH_WHAT % selector, ""',
    ),
    "dispatch-dry-run-ignored": (
        '    if dry_run:\n        return "", "", ""\n',
        '    if False:\n        return "", "", ""\n',
    ),
    "dispatch-display-name-ignored": (
        "by_name and selector.casefold() in _stable_workflow_names(root)",
        "False",
    ),
    "dispatch-json-stdin-trusted": (
        "dry = not json_stdin and _field_value(",
        "dry = _field_value(",
    ),
    "dispatch-last-field-ignored": (
        "        if sep and name == key:\n            found = value\n",
        "        if sep and name == key and found is None:\n            found = value\n",
    ),
    "dispatch-api-ignored": (
        "    found = _DISPATCH_ENDPOINT.search(endpoint)\n",
        "    found = None\n",
    ),
    "workflow-repo-before-verb": (
        "lead, verb, rest = shellscan._gh_parse(args[1:], GH_WORKFLOW_RUN_FLAGS, True)",
        "lead, verb, rest = [], args[1:2], args[2:]",
    ),
    "workspace-glob-through-path": (
        "glob.glob(pattern, root_dir=here)",
        "glob.glob(os.path.join(here, pattern))",
    ),
}

ASK_ENV = "RELEASE_ASKED"
ASK_VALUE = re.compile(r"\AASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z\Z")
RELEASE_SCRIPT = "release:local"
RELEASE_MODULE = "rediacc_ci.release.local"
# The Enterprise ring runner (box K2) and the `./run.sh enterprise release` / `python3 -m rediacc_ci enterprise release` spellings of it.
RINGS_MODULE = "rediacc_ci.release.rings_run"
RINGS_VERB = ["enterprise", "release"]
PACKAGE = "rediacc_ci"
# The writers of the release clone: the entry and the gates module it calls (box W2-A).
CLONE_WRITERS = (RELEASE_MODULE, "rediacc_ci.release.local_gates")

# The Worker deploy modules. PLAN-product-domain-rename (box W7) collapses the stable and edge Worker pairs into one shared set per region, so no stable Worker remains: every shared target of these is free, whatever `--target`, `TARGET` or `WORKER_NAME` names (operator ruling 4 of 2026-11-05, "the session deploys new shared regions without asking"). The exception is a real `--company` run (without `--company-bench`), which `_company_verdict` asks for.
WORKER_MODULES = (
    "rediacc_ci.deploy.deploy_account",
    "rediacc_ci.deploy.deploy_proxy",
    "rediacc_ci.deploy.console_executor",
    "rediacc_ci.deploy.account_secrets_local",
    "rediacc_ci.deploy.deploy_www",
    "rediacc_ci.deploy.set_account_worker_secrets",
    "rediacc_ci.deploy.set_www_worker_secrets",
    "rediacc_ci.ops.deploy_bench",
)
# The CLI's stable channel, promoted by CI/CD: each promote verb needs a proven ask.
STABLE_MODULES = (
    "rediacc_ci.deploy.promote_r2_to_stable",
    "rediacc_ci.deploy.promote_r2_to_stable_hotfix",
    "rediacc_ci.deploy.promote_docker_to_stable_hotfix",
    "rediacc_ci.release.mark_production",
)
# The release entry's own steps: refused raw, because the entry runs them in order behind its gates.
STEP_MODULES = (
    "rediacc_ci.deploy.upload_to_r2",
    "rediacc_ci.deploy.upload_repos_to_r2",
    "rediacc_ci.deploy.write_release_sentinel",
    "rediacc_ci.release.create_github_release",
    "rediacc_ci.release.tag_submodules",
    "rediacc_ci.release.update_homebrew_tap",
)
PUBLISH_MODULES = (*WORKER_MODULES, *STABLE_MODULES, *STEP_MODULES)
# PLAN-retire-nightlies-and-mentions S7: the stable entry asks, its dry run too.
STABLE_CHANNEL_WHAT = (
    "release:local --channel stable (a promotion of edge to the CLI channel Enterprise company "
    "Workers ride)"
)
# A branch release deploys a pushed branch head to the shared Workers that serve public eu/us/asia (operator ruling 2026-11-13T05:02Z); the entry parses with allow_abbrev=False, so the flag is judged as one exact word.
BRANCH_RELEASE_FLAG = "--branch-release"
DRY_RUN_FLAG = "--dry-run"
BRANCH_RELEASE_WHAT = (
    "release:local --branch-release (a pushed branch head to the shared edge Workers of "
    "public eu/us/asia)"
)
NO_CHANNEL_REFUSAL = (
    "release:local names no --channel edge after `--` (npm hands the script only the words "
    "after `--`)"
)
# The same refusal for `python3 -m rediacc_ci.release.local`, where npm is not involved and every word reaches the module (review 22a275ab.1).
NO_CHANNEL_MODULE_REFUSAL = "python3 -m %s names no --channel edge" % RELEASE_MODULE

WRANGLER_PUBLISH = ("deploy", "rollback", "publish")
# A bench or preview config, judged on the file NAME as a whole dot- or dash-separated word (`wrangler.bench-eu.toml`, `wrangler.preview-12.toml`): the directories above it say nothing about the Worker, so `/srv/bench-tools/wrangler.eu.toml` is the shared eu config, not a refusal (review 22a275ab.2). Edge configs are gone with PLAN-product-domain-rename.
_MODULE_CONFIG = re.compile(r"(?:\A|[.\-_])(?:bench|preview)(?:[.\-_]|\Z)")
# `wrangler pages deploy|publish` publishes a Pages site, which no release path runs (review 2e939f2a.6).
WRANGLER_PAGES_PUBLISH = ("deploy", "publish")
WRANGLER_VALUE_OPTIONS = ("-c", "--config", "-e", "--env", "--cwd", "--env-file")
GH_RELEASE_PUBLISH = ("create", "upload", "edit", "delete")
# The stable promotion is a dispatch of this workflow (PLAN-retire-nightlies-and-mentions D4, box G2): gh names a workflow by its file name, its `name:` (matched without regard to case) or its numeric id.
STABLE_WORKFLOW_FILE = "cd-release-stable.yml"
STABLE_WORKFLOW_REL = ".github/workflows/" + STABLE_WORKFLOW_FILE
# The `name:` the file carries today. The stable selector set is this name AND the one read from the file: the file is the source, so a rename moves the guard with it, and the recorded name keeps refusing the old spelling until it is updated here (and stands alone when the file cannot be read or decoded, or carries no top-level `name:` line).
STABLE_WORKFLOW_NAME = "CD - Release to Stable"
# `gh workflow run`'s flags (gh 2.x `workflow run --help`, plus the inherited `--repo`), in shellscan's pflag table form: (shorthand, takes a value).
GH_WORKFLOW_RUN_FLAGS = {
    "help": ("h", False),
    "repo": ("R", True),
    "raw-field": ("f", True),
    "field": ("F", True),
    "ref": ("r", True),
    "json": ("", False),
}
DISPATCH_DRY_RUN = "dry_run"
# strconv.ParseBool's false spellings, which pflag applies to `--json=<v>`.
GH_FALSE = frozenset(("0", "f", "F", "false", "FALSE", "False"))
_DISPATCH_ENDPOINT = re.compile(r"(?:\A|/)actions/workflows/([^/?#\s]+)/dispatches/?(?:[?#]|\Z)")
STABLE_DISPATCH_WHAT = "a dispatch of %s (%%s; the stable promotion)" % STABLE_WORKFLOW_FILE
UNRESOLVED_DISPATCH_WHAT = (
    "a dispatch of workflow id %s (an id this guard cannot resolve offline, judged as the stable "
    "promotion; name the workflow file instead)"
)
DOCKER_PUSH_VERBS = (("push",), ("image", "push"), ("manifest", "push"))
DOCKER_NAMES = ("docker", "docker-buildx", "podman", "docker-compose", "podman-compose")
# `docker compose push` pushes every service image, `compose publish` the project as an OCI artifact, and `compose build --push` builds and pushes (review 2e939f2a.6).
COMPOSE_PUSH_VERBS = ("push", "publish")
COMPOSE_VALUE_OPTIONS = (
    "-f",
    "--file",
    "-p",
    "--project-name",
    "--project-directory",
    "--profile",
    "--env-file",
    "--ansi",
    "--progress",
    "--parallel",
)
# The shorthands of `docker build`/`buildx build` that take a value; in a bundle (`-qo...`) the first of them takes the rest of the word, so `-otype=registry` is `--output type=registry` (pflag's rule, review 2e939f2a.5).
DOCKER_SHORT_VALUES = "tfom"
DOCKER_VALUE_OPTIONS = (
    "-t",
    "--tag",
    "-f",
    "--file",
    "--platform",
    "--builder",
    "-o",
    "--output",
    "--context",
    "-H",
    "--host",
)
NPM_VALUE_OPTIONS = ("--prefix", "-w", "--workspace", "--loglevel", "--userconfig", "-C")
NPM_RUN_VERBS = ("run", "run-script", "rum", "urn")
DOCKER_EXEC_VALUE_OPTIONS = (
    "-u",
    "--user",
    "-w",
    "--workdir",
    "-e",
    "--env",
    "--env-file",
    "--detach-keys",
)
# The console's GitLab mirror remote, `githooks.MIRROR_REMOTE` (.claude/rediacc_hooks/git/githooks.py), whose one admitted push carries `--follow-tags`.
MIRROR_REMOTE = "gitlab"
# A tag ref a release owns: `v1.2.3`, `refs/tags/v1.2.3`, or a pattern over them.
_TAG_REF = re.compile(r"\A(?:refs/tags/)?v[0-9*]")
# How deep wrappers and npm scripts are followed; past it the command is refused as unreadable.
MAX_DEPTH = 4

RELEASE_DIR = re.compile(r"(?:\A|/)\.ci/cache/release(?:/|\Z)")
RELEASE_LITERAL = re.compile(r"['\"](?:[^'\"\s]*/)?\.ci/cache/release(?:/|['\"])")
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]"
    r"|write_text|write_bytes|os\.replace|os\.rename|os\.remove|os\.unlink|os\.makedirs|os\.mkdir"
    r"|shutil\.|unlink|rmtree|mkdir|writeFileSync|appendFileSync|rmSync"
)
# Commands whose operands are what they change: any operand inside the clone is a write to it.
MUTATORS = (
    "rm",
    "rmdir",
    "mkdir",
    "mv",
    "touch",
    "truncate",
    "shred",
    "unlink",
    "tee",
    "chmod",
    "chown",
    "chgrp",
    "setfacl",
    "ln",
)
# git verbs that only read; any other verb run inside the clone changes it.
GIT_READ = (
    "status",
    "log",
    "show",
    "diff",
    "rev-parse",
    "ls-files",
    "ls-tree",
    "cat-file",
    "describe",
    "blame",
    "grep",
    "for-each-ref",
    "rev-list",
    "show-ref",
    "merge-base",
    "name-rev",
    "shortlog",
    "help",
    "version",
)

# The cheap pre-filter: a command naming none of these can neither publish nor reach the clone.
_PREFILTER = re.compile(
    r"wrangler|\bgh\b|\bgit\b|docker|buildx|rediacc_ci|release|deploy|upload_|promote_|sentinel"
    r"|tag_submodules|homebrew|mark_production|run\.sh|\bnpm\b|bws_env|\.ci/cache"
)

MESSAGE = """BLOCKED: this command publishes, or reaches the release clone, outside the sanctioned paths.

%s

EVERY WORKER DEPLOY IS FREE: the stable and edge Worker pairs are one shared set per region
(PLAN-product-domain-rename, operator ruling 4 of 2026-11-05):

    npm run release:local -- --channel edge [--dry-run] [--workers-only]
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_account --region <r>
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_proxy --target <t> --region <r>
    npx wrangler deploy --config wrangler.<region>.toml

THE CLI'S STABLE CHANNEL NEEDS AN ASK. A promote verb, a dispatch of cd-release-stable.yml
(`gh workflow run cd-release-stable.yml`; `-f dry_run=true` is free), or a raw wrangler deploy of
a config outside the shared region set, needs the operator's answer first, and the ASKED minute must match
an AskUserQuestion answer in this session's transcript (within 300 s):

    RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z <the command>

A branch release (`release:local -- --channel edge --workers-only --branch-release`, not a dry
run) deploys a pushed branch head to public production, and needs the same proven ask.

An Enterprise company's release (`rings_run` or `./run.sh enterprise release` without `--bench`
or `--dry-run`), or a Worker module run naming a real `--company`, needs the same proven ask.

`release:local -- --channel stable` (a promotion, its dry run included) needs the same proven ask. A raw
gh release, v* tag push, docker push or release step is never admitted here; the entry runs them
behind its gates and records each one.
"""


# --------------------------------------------------------------------------- the ASKED proof


def _asked_proven(ev, value):
    """True when the `ASKED:` minute in `value` matches an AskUserQuestion answer in the payload's transcript (`wl_checks._asked_in_transcript`, imported, never copied)."""
    transcript = ev.field("transcript_path")
    if not transcript:
        return False
    syspath.on_sys_path(plan_gate.STOP_DIR)
    try:
        import wl_checks
    except ImportError as exc:
        ev.warn(
            "block-unasked-release: wl_checks could not import (%s), so no ASKED: minute can "
            "be proven." % exc
        )
        return False
    return bool(wl_checks._asked_in_transcript(value, transcript))


# --------------------------------------------------------------------------- reading one run


def _base(name):
    return name.rsplit("/", 1)[-1]


def _positionals(args, value_options=()):
    """The words of `args` that are not options, skipping the value of each `value_options` spelling given apart from its option."""
    out = []
    k = 0
    while k < len(args):
        word = args[k]
        if word == "--":
            out.extend(args[k + 1 :])
            break
        if word in value_options:
            k += 2
            continue
        if word.startswith("-") and len(word) > 1:
            k += 1
            continue
        out.append(word)
        k += 1
    return out


def _option(args, name):
    """The last value `--name v` or `--name=v` gives in `args`, or ""."""
    found = ""
    for k, word in enumerate(args):
        if word == name and k + 1 < len(args):
            found = args[k + 1]
        elif word.startswith(name + "="):
            found = word[len(name) + 1 :]
    return found


def _join(cwd, *parts):
    """`parts` placed under `cwd`, an absolute part restarting the path."""
    path = cwd or ""
    for part in parts:
        if part:
            path = os.path.join(path, part)
    return os.path.normpath(path) if path else ""


def _module(run, where):
    """The dotted module a python run executes (`-m X`, or a script path under `.ci/`), or ""."""
    if not re.match(r"\Apython[0-9.]*\Z", _base(run.name)):
        return ""
    target = _python_target(list(run.argv)) or ""
    if not target.endswith(".py"):
        return target if target.startswith("rediacc_ci.") else ""
    path = _join(where, target).replace("\\", "/")
    found = re.search(r"(?:\A|/)(rediacc_ci/.+)\.py\Z", path)
    return found.group(1).replace("/", ".") if found else ""


def _module_args(run):
    """The words after the module or script a python run executes."""
    args = list(run.argv)
    for k, word in enumerate(args):
        if word == "-m":
            return args[k + 2 :]
        if word.startswith("-m") and len(word) > 2:
            return args[k + 1 :]
        if not word.startswith("-"):
            return args[k + 1 :]
    return []


def _declares_dry_run(root, module):
    path = os.path.join(str(root), ".ci", *module.split(".")) + ".py"
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return '"--dry-run"' in handle.read()
    except OSError:
        return False


def _npm_run(run):
    """`(script, args after the script, every npm argument)` for an `npm run <script>`, else None."""
    if _base(run.name) != "npm":
        return None
    args = list(run.argv)
    words = _positionals(args, NPM_VALUE_OPTIONS)
    if len(words) < 2 or words[0] not in NPM_RUN_VERBS:
        return None
    script = words[1]
    return script, args[args.index(script) + 1 :], args


def _values(args, names):
    """Every value any of `names` takes in `args`, apart (`-w x`) or attached (`--workspace=x`), up to `--`."""
    out = []
    for k, word in enumerate(args):
        if word == "--":
            break
        for name in names:
            if word == name and k + 1 < len(args):
                out.append(args[k + 1])
            elif word.startswith(name + "="):
                out.append(word[len(name) + 1 :])
    return out


def _package(directory):
    """The parsed `<directory>/package.json` as a dict, or {}."""
    try:
        with open(os.path.join(directory, "package.json"), encoding="utf-8") as handle:
            doc = json.load(handle)
    except (OSError, ValueError):
        return {}
    return doc if isinstance(doc, dict) else {}


def _workspaces(home):
    """`(root, {name: directory})`: the nearest of `home` and its parents whose package.json declares `workspaces`, and each workspace it globs to, by its package name. `(home, {})` when none declares any."""
    here = home
    while True:
        spaces = _package(here).get("workspaces")
        if isinstance(spaces, dict):
            spaces = spaces.get("packages")
        if isinstance(spaces, list):
            found = {}
            for pattern in spaces:
                if not isinstance(pattern, str) or pattern.startswith("!"):
                    continue
                # The pattern is globbed UNDER `here` (`root_dir`), never joined onto it: a project path holding `[`, `*` or `?` would read as glob syntax and match nothing, so no workspace would be judged (review 7f22f490.4).
                for leaf in sorted(glob.glob(pattern, root_dir=here)):
                    directory = os.path.join(here, leaf)
                    name = _package(directory).get("name")
                    if isinstance(name, str):
                        found[name] = os.path.normpath(directory)
            return here, found
        parent = os.path.dirname(here)
        if not here or parent == here:
            return home, {}
        here = parent


def _npm_dirs(where, args):
    """Every directory an `npm run` runs its script in: the prefix (`--prefix`, `-C`, else the run's own directory), or, when workspaces are selected, each one. `-w`/`--workspace` names a workspace by PATH or by package NAME (review 2e939f2a.4), and repeats; `--workspaces`/`-ws` selects all of them, and `--include-workspace-root` adds the root back."""
    home = _join(where, _option(args, "--prefix") or _option(args, "-C"))
    picked = _values(args, ("-w", "--workspace"))
    every = "-ws" in args or _bool_on(args, "--workspaces") or _bool_on(args, "--ws")
    if not picked and not every:
        return [home]
    root, spaces = _workspaces(home)
    dirs = list(spaces.values()) if every else []
    for value in picked:
        paths = [_join(base, value) for base in (home, root)]
        hit = next((d for d in paths if os.path.isfile(os.path.join(d, "package.json"))), "")
        if hit:
            dirs.append(hit)
        elif value in spaces:
            dirs.append(spaces[value])
        else:
            # A parent directory of workspaces selects every workspace inside it.
            dirs.extend(d for d in spaces.values() for p in paths if d.startswith(p + os.sep))
    if _bool_on(args, "--include-workspace-root"):
        dirs.append(root)
    return list(dict.fromkeys(dirs))


def _npm_script_text(directory, script):
    """The text of `script` in `<directory>/package.json`, or ""."""
    try:
        with open(os.path.join(directory, "package.json"), encoding="utf-8") as handle:
            scripts = json.load(handle).get("scripts") or {}
    except (OSError, ValueError, AttributeError):
        return ""
    text = scripts.get(script) if isinstance(scripts, dict) else None
    return text if isinstance(text, str) else ""


def _channel(args, npm):
    """The `--channel` a run of the entry hands the script. For npm only the words AFTER `--` reach it: measured on npm 11.21.0, `npm run s --dry-run` hands the script no argument at all and sets `npm_config_dry_run=true` instead, and `--channel` is read the same way."""
    if not npm:
        return _option(args, "--channel")
    tail = args[args.index("--") + 1 :] if "--" in args else []
    return _option(tail, "--channel")


def _entry_words(args, npm):
    """The words a run of the entry hands the script: for npm only those after `--` (`_channel` says why), for the module every word."""
    if not npm:
        return list(args)
    return args[args.index("--") + 1 :] if "--" in args else []


def _entry_verdict(channel, npm, words=()):
    """`(kind, what, note)` for a run of the release entry on `channel` with the script's own `words`, launched through `npm run` when `npm` is true."""
    if channel == "edge":
        if BRANCH_RELEASE_FLAG in words and DRY_RUN_FLAG not in words:
            return "ask", BRANCH_RELEASE_WHAT, ""
        return "", "", ""
    if channel == "stable":
        return "ask", STABLE_CHANNEL_WHAT, ""
    return "refuse", NO_CHANNEL_REFUSAL if npm else NO_CHANNEL_MODULE_REFUSAL, ""


def _tag_ref(ref):
    """Does one push refspec side name a release tag?"""
    return _TAG_REF.match(ref) is not None


def _mirror_push(operands):
    """Is this the GitLab mirror push of `main` (`githooks.MIRROR_REMOTE`, one refspec `main:main` or `refs/heads/main:refs/heads/main`)?"""
    return operands[:1] == [MIRROR_REMOTE] and operands[1:] in (
        ["main:main"],
        ["refs/heads/main:refs/heads/main"],
    )


def _pushes_release_tag(args):
    parsed = shellscan.git_push_args(args)
    if parsed.on("dry-run"):
        return ""
    if parsed.on("tags"):
        return "git push --tags (every tag, the v* release tags included)"
    if parsed.on("mirror"):
        return "git push --mirror (every ref, the v* release tags included)"
    # `--follow-tags` also pushes every annotated tag that points into the pushed history, so a v* release tag rides a branch push (review 2e939f2a.1). The one push that carries it by design is the GitLab mirror push of step 6b in .claude/commands/pr-merge.md, `git push gitlab refs/heads/main:refs/heads/main --follow-tags`; it copies only what GitHub's `main` holds, and `block_push_to_protected_branch` with the git-level `pre-push` hook (`githooks._mirror_push_refusal`) judge its URL and refs.
    if parsed.on("follow-tags") and not _mirror_push(parsed.operands):
        return "git push --follow-tags (the annotated v* release tags in the pushed history ride along)"
    for spec in parsed.operands[1:]:
        for side in spec.lstrip("+").split(":"):
            if side and _tag_ref(side):
                return "git push of the release tag `%s`" % spec
    return ""


def _wrapped(run, where):
    """The command a wrapper hands its tail to (`run.sh devbox exec`, `bws_env exec`, `docker exec`), as text, or None."""
    args = list(run.argv)
    name = _base(run.name)
    if name == "run.sh" and args[:2] == ["devbox", "exec"]:
        tail = args[2:]
        return shlex.join(tail[1:] if tail[:1] == ["--"] else tail)
    if _module(run, where) == "rediacc_ci.core.bws_env":
        rest = _module_args(run)
        if rest[:1] == ["exec"] and "--" in rest:
            return shlex.join(rest[rest.index("--") + 1 :])
        return None
    if _module(run, where) == RELEASE_MODULE:
        # `_bind --spec ... -- CMD` (the entry's own verb) only copies bound store names, then runs CMD: CMD is the command to judge, and the entry itself is not run (it names no --channel).
        rest = _module_args(run)
        if rest[:1] == ["_bind"] and "--" in rest:
            return shlex.join(rest[rest.index("--") + 1 :])
        return None
    if name == "docker" and args[:1] == ["exec"]:
        # The container is the first word that is neither an option nor an option's value; everything after it is the container's own argv, its options included (`bash -lc '...'`).
        k = 1
        while k < len(args):
            if args[k] in DOCKER_EXEC_VALUE_OPTIONS:
                k += 2
            elif args[k].startswith("-"):
                k += 1
            else:
                return shlex.join(args[k + 1 :]) if k + 1 < len(args) else None
        return None
    return None


def _module_publish(module, rest, root):
    """`(kind, what, note)` for a run of one publish module with arguments `rest`."""
    if _asks_help(rest, ("--help", "-h")) and _declares_help(root, module):
        return "", "", ""
    if "--dry-run" in rest and _declares_dry_run(root, module):
        return "", "", ""
    if module in STEP_MODULES:
        return "refuse", "python3 -m %s (a step of the release entry)" % module, ""
    if module in WORKER_MODULES:
        return _company_verdict(module, rest)
    return "ask", "python3 -m %s (stable)" % module, ""


def _company_verdict(module, rest):
    """`(kind, what, note)` for a Worker module run: free for a shared Worker set or a bench company, an ask for a real company's own Worker (`--company` without `--company-bench`)."""
    head = rest[: rest.index("--")] if "--" in rest else rest
    if _option(head, "--company") and not _bool_on(head, "--company-bench"):
        return "ask", "python3 -m %s --company (a real Enterprise company's Worker)" % module, ""
    return "", "", ""


def _rings_verdict(rest, root):
    """`(kind, what, note)` for a run of the ring runner with arguments `rest`: `--bench`, `--dry-run` and `--help` are free, a real company's release needs a proven ask."""
    if _asks_help(rest, ("--help", "-h")) and _declares_help(root, RINGS_MODULE):
        return "", "", ""
    if _bool_on(rest, "--dry-run") and _declares_dry_run(root, RINGS_MODULE):
        return "", "", ""
    if _bool_on(rest, "--bench"):
        return "", "", ""
    return "ask", "%s (a real Enterprise company's release)" % RINGS_MODULE, ""


def _region_ids(root):
    """The region ids `regions.json` at the project root lists, or () when it cannot be read: an unreadable list makes no config a shared region Worker's, the fail-closed side."""
    try:
        with open(os.path.join(str(root), "regions.json"), encoding="utf-8") as handle:
            regions = json.load(handle).get("regions")
    except (OSError, ValueError, AttributeError):
        return ()
    if not isinstance(regions, list):
        return ()
    return tuple(r["id"] for r in regions if isinstance(r, dict) and isinstance(r.get("id"), str))


# Where the shared region Workers' `wrangler.<region>.toml` files live.
SHARED_CONFIG_DIRS = ("workers/account", "workers/proxy")


def _shared_config_dir(config):
    """Is `config` named bare (it resolves in the working directory) or kept in a shared region Worker's directory? A region-shaped file in an arbitrary directory is no shared Worker's config (review 12dc57a0.1)."""
    folder = os.path.dirname(config.replace("\\", "/"))
    if not folder:
        return True
    folder = os.path.normpath(folder).replace("\\", "/")
    if folder == ".":
        return True  # `./wrangler.eu.toml` is the same bare name (review 01df8032.2)
    return any(folder == d or folder.endswith("/" + d) for d in SHARED_CONFIG_DIRS)


def _wrangler_publish(args, root):
    """`(kind, what, note)` for a `wrangler` run: a publish on a shared region Worker's `wrangler.<region>.toml` is free, one on a bench or preview config is refused for its module, and one on any other config needs a proven ask."""
    words = _positionals(args, WRANGLER_VALUE_OPTIONS)
    sub = words[0] if words else ""
    if sub == "pages" and words[1:2] and words[1] in WRANGLER_PAGES_PUBLISH:
        return "refuse", "wrangler pages %s (publishes a Pages site)" % words[1], ""
    publishes = sub in WRANGLER_PUBLISH or (sub == "versions" and words[1:2] == ["deploy"])
    if not publishes or "--dry-run" in args:
        return "", "", ""
    verb = " ".join(words[:2] if sub == "versions" else [sub])
    config = _option(args, "--config") or _option(args, "-c") or "wrangler.toml"
    name = _base(config.replace("\\", "/")).lower()
    if _MODULE_CONFIG.search(name):
        return (
            "refuse",
            "wrangler %s on %s (a bench or preview Worker deploys through its module)"
            % (verb, config),
            "",
        )
    if name in ["wrangler.%s.toml" % r for r in _region_ids(root)] and _shared_config_dir(config):
        return "", "", ""
    return "ask", "wrangler %s on %s (no shared region Worker's config)" % (verb, config), ""


def _asks_help(args, words=("--help",)):
    """Does a help flag (`words`) stand among the options (before any `--`) where it cannot be an option's value? A help run publishes nothing, but `docker buildx build --push -t --help .` and `gh release create v1 --notes --help` hand `--help` to `-t` and `--notes` and publish (review 7f22f490.3); `upload_to_r2 --channel --help` does the same. Without each tool's table of value options, a help word right after a bare option word (`-t`, `--notes`, `-qt`; not `--x=v`) is read as that option's value: a help run spelled that way is judged as a publish, the fail-closed side."""
    head = args[: args.index("--")] if "--" in args else args
    for k, word in enumerate(head):
        if word not in words:
            continue
        before = head[k - 1] if k else ""
        if not (before.startswith("-") and len(before) > 1 and "=" not in before):
            return True
    return False


def _declares_help(root, module):
    """Does the module honour a help flag at all? argparse does by default; a hand parser does when its source names `"--help"`. `promote_r2_to_stable` takes no argv and `deploy_account`/`deploy_www` store `--help` as one more key, so `--help` on them publishes as if it were absent."""
    path = os.path.join(str(root), ".ci", *module.split(".")) + ".py"
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        return False
    return "argparse.ArgumentParser(" in text or '"--help"' in text


def _short_values(args, letter):
    """Every value the shorthand `-<letter>` takes in `args`: apart (`-o v`), attached (`-ov`, `-o=v`), or closing a bundle of value-less shorthands (`-qov`). Measured on pflag's rule: the first value-taking letter of a bundle takes the rest of the word."""
    out = []
    for k, word in enumerate(args):
        if word == "--":
            break
        if not word.startswith("-") or word.startswith("--") or len(word) < 2:
            continue
        for j, char in enumerate(word[1:], start=1):
            if char not in DOCKER_SHORT_VALUES:
                continue
            if char == letter:
                rest = word[j + 1 :].removeprefix("=")
                if rest:
                    out.append(rest)
                elif k + 1 < len(args):
                    out.append(args[k + 1])
            break
    return out


def _bool_on(args, name):
    """Is the boolean `name` set, as `--name` or `--name=<anything but false/0>`?"""
    on = False
    for word in args:
        if word == "--":
            break
        if word == name:
            on = True
        elif word.startswith(name + "="):
            on = word[len(name) + 1 :].lower() not in ("false", "0")
    return on


def _compose_publish(name, args):
    """`(kind, what, note)` for the words after `docker compose` (or a `docker-compose` run)."""
    words = _positionals(args, COMPOSE_VALUE_OPTIONS)
    verb = words[0] if words else ""
    if verb in COMPOSE_PUSH_VERBS:
        return "refuse", "%s %s" % (name, verb), ""
    if verb == "build" and _bool_on(args, "--push"):
        return "refuse", "%s build --push" % name, ""
    return "", "", ""


def _docker_publish(name, args):
    if name in ("docker-compose", "podman-compose"):
        return _compose_publish(name, args)
    words = _positionals(args, DOCKER_VALUE_OPTIONS)
    if words[:1] == ["compose"]:
        return _compose_publish("%s compose" % name, args[args.index("compose") + 1 :])
    if any(tuple(words[: len(v)]) == v for v in DOCKER_PUSH_VERBS):
        return "refuse", "%s %s" % (name, " ".join(words[:2])), ""
    building = "build" in words[:2] or words[:1] == ["buildx"]
    outputs = [_option(args, "--output"), *_short_values(args, "o")]
    if building and (
        _bool_on(args, "--push") or any("type=registry" in o or "push=true" in o for o in outputs)
    ):
        return "refuse", "%s %s --push" % (name, " ".join(words[:2])), ""
    if words[:3] == ["buildx", "imagetools", "create"] and "--dry-run" not in args:
        return "refuse", "docker buildx imagetools create (writes a registry tag)", ""
    return "", "", ""


SHELL_VALUE_OPTIONS = ("-o", "+o", "-O", "+O", "--rcfile", "--init-file")


def _short_cluster_values(word):
    """How many following words a short-option cluster consumes: one per `o` or `O` in it, wherever it sits (`-eo pipefail`, `-oe pipefail`, `-ouo a b`; reviews d36a2709.1, 77c5fd2a.1). Bash's own rule: each `o` in a cluster takes the next word as its option name, in order."""
    if len(word) > 2 and word[0] in "-+" and word[1] != "-" and word[1:].isalpha():
        return sum(1 for ch in word[1:] if ch in "oO")
    return 0


def _shell_script_index(args):
    """Index of the script a shell runs: the first word that is no option, skipping the value of an option that takes one (`bash -o pipefail ./run.sh ...`, review 01df8032.1)."""
    k = 0
    while k < len(args):
        word = args[k]
        if word in SHELL_VALUE_OPTIONS:
            k += 2
            continue
        consumed = _short_cluster_values(word)
        if consumed:
            k += 1 + consumed
            continue
        if not word.startswith(("-", "+")) or word in ("-", "+"):
            return k
        k += 1
    return None


def _publish(run, where, root):
    """`(kind, what, note)` for one run: kind "refuse", "ask" (needs a proven RELEASE_ASKED), or "" (free, or not a publish)."""
    name = _base(run.name)
    args = list(run.argv)
    npm = _npm_run(run)
    if npm is not None and npm[0] == RELEASE_SCRIPT:
        return _entry_verdict(
            _channel(npm[1], npm=True), npm=True, words=_entry_words(npm[1], npm=True)
        )
    module = _module(run, where)
    if module == RELEASE_MODULE:
        rest = _module_args(run)
        return _entry_verdict(
            _channel(rest, npm=False), npm=False, words=_entry_words(rest, npm=False)
        )
    if module == RINGS_MODULE:
        return _rings_verdict(_module_args(run), root)
    if name == "run.sh" and args[:2] == RINGS_VERB:
        return _rings_verdict(args[2:], root)
    if name in ("sh", "bash", "zsh", "dash"):
        # `bash ./run.sh enterprise release` runs the same entry through an interpreter (review fcf8830e.5): the script is the first word that is no option.
        script = _shell_script_index(args)
        if (
            script is not None
            and _base(args[script]) == "run.sh"
            and args[script + 1 : script + 3] == RINGS_VERB
        ):
            return _rings_verdict(args[script + 3 :], root)
    package = _base(run.name).startswith("python") and _python_target(args) == PACKAGE
    if package and _module_args(run)[:2] == RINGS_VERB:
        return _rings_verdict(_module_args(run)[2:], root)
    if _asks_help(args) and (name.startswith("wrangler") or name in ("gh", *DOCKER_NAMES)):
        return "", "", ""
    if name.startswith("wrangler"):
        return _wrangler_publish(args, root)
    if name == "gh":
        words = _positionals(args, ("-R", "--repo"))
        if words[:1] == ["release"] and words[1:2] and words[1] in GH_RELEASE_PUBLISH:
            return "refuse", "gh release %s" % words[1], ""
        return _gh_dispatch(args, root)
    if name == "git":
        _globals, verb, rest = commit_policy.git_split(args)
        what = _pushes_release_tag(rest) if verb == "push" else ""
        return ("refuse", what, "") if what else ("", "", "")
    if name in DOCKER_NAMES:
        return _docker_publish(name, args)
    if module in PUBLISH_MODULES:
        return _module_publish(module, _module_args(run), root)
    return "", "", ""


def _stable_workflow_names(root):
    """The casefolded stable selector names: the `name:` read from the workflow file under `root` together with the recorded `STABLE_WORKFLOW_NAME`, both whenever the file yields a name, so a rename in the file adds the new spelling without dropping the old one; only the recorded name when the file cannot be read, is not UTF-8 (review 1c35b2e6.3: a `UnicodeDecodeError` escaped the `OSError` arm), or carries no top-level `name:` line (review 01413920.1)."""
    try:
        with open(os.path.join(str(root), STABLE_WORKFLOW_REL), encoding="utf-8") as handle:
            found = re.search(r"^name:[ \t]*(.+?)[ \t]*$", handle.read(), re.MULTILINE)
    except (OSError, ValueError):
        found = None
    name = found.group(1).strip("'\"") if found else STABLE_WORKFLOW_NAME
    return {name.casefold(), STABLE_WORKFLOW_NAME.casefold()}


def _dispatch_verdict(selector, dry_run, root, by_name=True):
    """`(kind, what, note)` for a dispatch of the workflow `selector` names: its file name (a path's last part), its `name:` when `by_name` (gh's selector; the REST endpoint takes only a file name or an id), or a numeric id. A stable dispatch asks unless it is a dry run; an id asks too, since no offline read can say which workflow it is."""
    stable = _base(selector) == STABLE_WORKFLOW_FILE or (
        by_name and selector.casefold() in _stable_workflow_names(root)
    )
    if not stable and not selector.isdigit():
        return "", "", ""
    if dry_run:
        return "", "", ""
    if not stable:
        return "ask", UNRESOLVED_DISPATCH_WHAT % selector, ""
    return "ask", STABLE_DISPATCH_WHAT % selector, ""


def _field_value(fields, key):
    """The value the LAST `key=<v>` among `fields` gives (gh builds a map, so a later field wins), or None."""
    found = None
    for field in fields:
        name, sep, value = field.partition("=")
        if sep and name == key:
            found = value
    return found


def _gh_dispatch(args, root):
    """`(kind, what, note)` for a `gh workflow run <workflow>` or a `gh api .../actions/workflows/<workflow>/dispatches` call. The dry run is admitted only from an inline field reading exactly `true`: `--json` (inputs on stdin) and `--input <file>` carry the inputs where this guard cannot read them, so those ask."""
    if args[:1] == ["workflow"]:
        # The inherited `--repo` may stand before the verb (`gh workflow -R o/r run X`), so the verb is the first operand, not the second word.
        lead, verb, rest = shellscan._gh_parse(args[1:], GH_WORKFLOW_RUN_FLAGS, True)
        if verb != ["run"]:
            return "", "", ""
        tail, operands, _rest = shellscan._gh_parse(rest, GH_WORKFLOW_RUN_FLAGS, False)
        if not operands:
            return "", "", ""
        flags = [*lead, *tail]
        fields = [v for n, v in flags if n in ("raw-field", "field")]
        json_stdin = any(n == "json" and v not in GH_FALSE for n, v in flags)
        dry = not json_stdin and _field_value(fields, DISPATCH_DRY_RUN) == "true"
        return _dispatch_verdict(operands[0], dry, root)
    if args[:1] != ["api"]:
        return "", "", ""
    parsed = shellscan.gh_args(args)
    endpoint = next(iter(parsed.operands), "")
    found = _DISPATCH_ENDPOINT.search(endpoint)
    if not found:
        return "", "", ""
    fields = [*parsed.values("raw-field"), *parsed.values("field")]
    dry = parsed.last("input") is None and (
        _field_value(fields, "inputs[%s]" % DISPATCH_DRY_RUN) == "true"
    )
    return _dispatch_verdict(found.group(1), dry, root, by_name=False)


def _judge(cmd, where_root, env, root, depth, found):
    """Append `(kind, what, note, env)` to `found` for every publish in `cmd`, wrappers and npm scripts followed."""
    if depth > MAX_DEPTH:
        found.append(("refuse", "a command nested more than %d levels deep" % MAX_DEPTH, "", env))
        return
    launcher_env = dict(env)
    for run in shellscan.every_run(cmd):
        where = _join(where_root, run.cwd or "")
        # A command `npx` or `find -exec` launches inherits the launcher's environment, which the walk lists on the launcher alone: `RELEASE_ASKED=... npx wrangler deploy` carries the ask to wrangler.
        merged = dict(launcher_env if run.launch is not None else env)
        merged.update(run.env)
        if run.launch is None:
            launcher_env = merged
        inner = _wrapped(run, where)
        if inner is not None:
            _judge(inner, where, merged, root, depth + 1, found)
            continue
        kind, what, note = _publish(run, where, root)
        if kind:
            found.append((kind, what, note, merged))
            continue
        npm = _npm_run(run)
        # The entry is judged by name above, on the words npm hands it; following its script text too would judge it twice.
        if npm is None or npm[0] == RELEASE_SCRIPT:
            continue
        script, args, npm_args = npm
        tail = args[args.index("--") + 1 :] if "--" in args else []
        for home in _npm_dirs(where, npm_args):
            text = _npm_script_text(home, script)
            if text:
                _judge(
                    ("%s %s" % (text, shlex.join(tail))).strip(),
                    home,
                    merged,
                    root,
                    depth + 1,
                    found,
                )


# --------------------------------------------------------------------------- the shell-write twin


def _in_release(word, where=None, base=None):
    """Is `word`, placed in the run's directory, inside `.ci/cache/release/` (as typed, or where the disk resolves it)?"""
    if not word:
        return False
    forms = [word]
    if where and not word.startswith("/"):
        forms.append(_join(where, word))
    if any(RELEASE_DIR.search(f.replace("\\", "/")) for f in forms):
        return True
    if not base or len(word) >= 4096 or "\n" in word or "\0" in word:
        return False
    try:
        landed = os.path.realpath(os.path.join(base, word))
    except (OSError, ValueError):
        return False
    return RELEASE_DIR.search(landed.replace("\\", "/")) is not None


def _operands(run, argv):
    ops = [a for a in argv if not (a.startswith("-") and len(a) > 1)]
    return shellscan.xargs_fed_operands(run, ops)


def _interpreter_write(run, name, cmd, cwd, where, base):
    text, kind = shellscan.interpreter_program(run, cmd, cwd)
    code = " ".join(run.argv)
    if kind in ("stdin", "file") and text:
        code += "\n" + text
    if _in_release(".", where, base) and WRITE_CODE.search(code):
        return "%s code that writes inside the release clone" % name
    for line in code.splitlines():
        if RELEASE_LITERAL.search(line) and WRITE_CODE.search(line):
            return "%s code that writes into the release clone" % name
    # A Python program is also read by its write calls (`shellscan.python_writes_to`), so a path joined on another line, an aliased import (`from shutil import copyfile as c`) or a loop over a list reaches the clone too (sweep a43284ad).
    python = name.startswith("python") and text
    # A path the command line hands the program is read off the command line (`shellscan.python_handed_words`, item #0462d302).
    if python and shellscan.python_writes_to(text, lambda s: _in_release(s, where, base), run, cmd):
        return "%s code that writes into the release clone" % name
    return ""


def _run_write(run, cmd, cwd):
    """A short description of the write one run makes into `.ci/cache/release/`, or ""."""
    name = _base(run.name)
    argv = list(run.argv)
    where = _join(str(cwd or ""), shellscan.write_directory(run.cwd, cwd) or "")
    base = where if os.path.isabs(where) else None
    if _module(run, where) in CLONE_WRITERS:
        return ""
    npm = _npm_run(run)
    if npm is not None and npm[0] == RELEASE_SCRIPT:
        return ""
    for target in shellscan.redirect_targets(run):
        if _in_release(target, where, base):
            return "redirect into %s" % target
    operands = _operands(run, argv)
    if name in MUTATORS and any(_in_release(a, where, base) for a in operands):
        return "%s on the release clone" % name
    edits = shellscan.in_place_edit(run) is not None
    if edits and any(_in_release(a, where, base) for a in operands):
        return "%s -i on the release clone" % name
    copies = shellscan.run_copies(run, argv, cwd)
    if copies is not None and any(_in_release(d, where, base) for d in copies[1]):
        return "%s onto the release clone" % name
    if name == "dd" and any(a.startswith("of=") and _in_release(a[3:], where, base) for a in argv):
        return "dd of= the release clone"
    if name == "git":
        globals_, verb, _rest = commit_policy.git_split(argv)
        places = [_git_target.chain(globals_) or ".", *_git_target.redirects(globals_)]
        if verb and verb not in GIT_READ and any(_in_release(p, where, base) for p in places):
            return "git %s inside the release clone" % verb
    for word, _how in shellscan.output_landings(run, argv, cwd):
        if _in_release(word, where, base):
            return "%s writing %s" % (name, word)
    if name.startswith(shellscan.INTERPRETER_NAMES):
        return _interpreter_write(run, name, cmd, cwd, where, base)
    return ""


def _release_write(cmd, cwd):
    """A short description of the first agent write into `.ci/cache/release/` in `cmd`, or ""."""
    base_cwd = cwd if cwd and os.path.isabs(str(cwd)) else None
    for target in shellscan.write_targets(cmd):
        if _in_release(target, cwd, base_cwd):
            return "redirect into %s" % target
    for run in shellscan.every_run(cmd):
        what = _run_write(run, cmd, cwd)
        if what:
            return what
    return ""


# --------------------------------------------------------------------------- the verdict


def _ask_verdict(ev, what, env):
    """`(refusal, note)` for one finding that needs a proven RELEASE_ASKED."""
    value = env.get(ASK_ENV) or ""
    if not value:
        return "  %s: carries no %s=ASKED:<YYYY-MM-DDTHH:MM>Z" % (what, ASK_ENV), ""
    if not ASK_VALUE.match(value):
        return "  %s: %s=%r is not ASKED:<YYYY-MM-DDTHH:MM>Z" % (what, ASK_ENV, value), ""
    if not _asked_proven(ev, value):
        return (
            "  %s: %s=%s matches no AskUserQuestion answer in this session's transcript "
            "(within 300 s)" % (what, ASK_ENV, value)
        ), ""
    return "", "%s admitted by %s=%s" % (what, ASK_ENV, value)


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if cmd in ("", "null") or not _PREFILTER.search(cmd):
        return hookio.ALLOW
    root = ev.project_dir
    cwd = ev.field("cwd") or root
    found: list[tuple[str, str, str, dict[str, str]]] = []
    _judge(cmd, cwd, {}, root, 0, found)

    refusals = []
    notes = []
    for kind, what, note, env in found:
        if kind == "refuse":
            refusals.append("  %s: a raw publish verb" % what)
        elif kind == "note":
            notes.append(note)
        elif kind == "ask":
            refusal, admitted = _ask_verdict(ev, what, env)
            refusals.extend([refusal] if refusal else [])
            notes.extend([admitted] if admitted else [])
    write = _release_write(cmd, cwd)
    if write:
        refusals.append(
            "  %s: .ci/cache/release/ is the release clone, written only by the entry and its "
            "gates; a hand edit there makes the cleanliness gate prove nothing" % write
        )
    if refusals:
        ev.warn_raw(MESSAGE % "\n".join(refusals))
        return hookio.DENY
    for note in notes:
        ev.warn("NOTE (block-unasked-release): %s." % note)
    return hookio.ALLOW

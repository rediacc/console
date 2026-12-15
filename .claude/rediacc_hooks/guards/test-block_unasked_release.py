#!/usr/bin/env python3
"""Control harness for block_unasked_release: the release entry only when asked, a real Enterprise company's release only when asked, no raw publish verb, no hand write into the release clone.

BOTH DIRECTIONS, through the real dispatcher. Every refusal has an admission twin that differs by one planted fact: `--dry-run` after `--` against before it (a branch release's included), a proven `RELEASE_ASKED` minute against an unproven, malformed or missing one, `--target bench` against another target, `--region eu` against another region, a branch push against a `v*` tag push, a build against a push, a read of the release clone against a write.

THE ASKED PROOF is driven against a planted transcript holding one AskUserQuestion answered at 00:00:30Z: `ASKED:2026-01-01T00:00Z` is inside the 300 s window and `ASKED:2026-01-01T00:10Z` is not, and the same proven minute with no transcript in the payload is refused.

THE MUTANTS ARE PROVEN HERE TOO. The guard's DEFECT and every one of its MUTANTS are planted in a copy run through the same payloads, and each must flip its named refusal to allowed; a suite whose green did not depend on that line would pass the copy too.

THE SHAPE IS PRINTED: the number of cases, how many were refused and admitted, and every control that fired, so a collapse to zero is visible rather than green.
"""

import importlib.util
import json
import os
import pathlib
import sys
import tempfile

import _hookpath

from rediacc_hooks import guards
from rediacc_hooks.guards import _edit_suite, _harness
from rediacc_hooks.wellknown import GH_REPO, IMAGE_REGISTRY

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[2]
DISPATCH = str(HERE.parent / "dispatch.py")
STEM = "block_unasked_release"
GUARD = HERE / ("%s.py" % STEM)
G = guards.load(STEM)

_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", REPO / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/runtmp.py is missing" % __file__)
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("guard-unasked-release-")


def transcript(answer_ts):
    """A lead transcript holding one AskUserQuestion and its answer at `answer_ts`."""
    return _edit_suite.transcript(answer_ts, RUN_TMP)


def workspace_fixture(prefix="npm-ws-"):
    """A project root whose `workspaces` glob holds two packages: `@fx/site`, whose `deploy` is a `wrangler deploy`, and `@fx/lib`, whose `deploy` only echoes. `-w` names them by package name or by path."""
    top = pathlib.Path(tempfile.mkdtemp(prefix=prefix, dir=RUN_TMP))
    (top / "package.json").write_text(json.dumps({"name": "fx", "workspaces": ["sites/*"]}))
    for leaf, name, deploy in (("a", "@fx/site", "wrangler deploy"), ("b", "@fx/lib", "echo hi")):
        (top / "sites" / leaf).mkdir(parents=True)
        (top / "sites" / leaf / "package.json").write_text(
            json.dumps({"name": name, "scripts": {"deploy": deploy}})
        )
    return str(top)


WS = workspace_fixture()
# The same tree under a directory whose name is glob syntax (review 7f22f490.4).
WS_GLOBBY = workspace_fixture("npm-ws-[1]*?-")
TR = transcript("2026-01-01T00:00:30Z")
ASK = "RELEASE_ASKED=ASKED:2026-01-01T00:00Z"
ASK_ELSEWHERE = "RELEASE_ASKED=ASKED:2026-01-01T00:10Z"
ENTRY = "npm run release:local -- --channel edge"
BRANCH = ENTRY + " --workers-only --branch-release"
PY = "PYTHONPATH=.ci python3 -m"
CLONE = ".ci/cache/release/abc"
BWS = "%s rediacc_ci.core.bws_env exec --profile deploy-workers --" % PY
DEVBOX = "./run.sh devbox exec --"
WWW = "%s rediacc_ci.deploy.deploy_www" % PY
PROMOTE = "%s rediacc_ci.deploy.promote_r2_to_stable" % PY
ACCT_SECRETS = "rediacc_ci.deploy.set_account_worker_secrets"
STABLE_RUN = "gh workflow run cd-release-stable.yml"

B, A = True, False

# (name, command, transcript, expect_blocked, stderr needle; "!x" means x must be absent)
CASES = [
    # ------------------------------------------------------------- the entry: edge free, stable asked (its dry run too)
    ("entry: edge, no ASKED", ENTRY, None, A, "!BLOCKED"),
    ("entry: edge, dry run", ENTRY + " --dry-run", None, A, ""),
    ("entry: edge, --channel=edge", "npm run release:local -- --channel=edge", None, A, ""),
    ("entry: edge by module", "%s rediacc_ci.release.local --channel edge" % PY, None, A, ""),
    ("entry: edge inside the devbox", "%s %s" % (DEVBOX, ENTRY), None, A, ""),
    ("entry: edge under bws_env", "%s %s" % (BWS, ENTRY), None, A, ""),
    ("entry: edge inside bash -c", "bash -c '%s'" % ENTRY, None, A, ""),
    (
        "entry: edge, npm --prefix spelling",
        "npm --prefix . run release:local -- --channel edge",
        None,
        A,
        "",
    ),
    (
        "entry: channel before the separator",
        "npm run release:local --channel edge",
        None,
        B,
        "names no --channel edge",
    ),
    ("entry: no channel", "npm run release:local", None, B, "names no --channel edge"),
    (
        "entry by module, no channel: the reason names no npm",
        "%s rediacc_ci.release.local --dry-run" % PY,
        None,
        B,
        "python3 -m rediacc_ci.release.local names no --channel edge",
    ),
    ("entry: no channel, dry run", "npm run release:local -- --dry-run", None, B, "no --channel"),
    (
        "entry: stable channel",
        "npm run release:local -- --channel stable",
        None,
        B,
        "release:local --channel stable (a promotion",
    ),
    (
        "entry: stable channel, dry run",
        "npm run release:local -- --channel stable --dry-run",
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "entry: stable channel with a proven ASKED",
        "%s npm run release:local -- --channel stable" % ASK,
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "entry: stable channel, dry run with a proven ASKED",
        "%s npm run release:local -- --channel stable --dry-run" % ASK,
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "entry: stable channel, ASKED matching no answer",
        "%s npm run release:local -- --channel stable" % ASK_ELSEWHERE,
        TR,
        B,
        "matches no AskUserQuestion answer",
    ),
    (
        "entry: stable channel, ASKED with no transcript",
        "%s npm run release:local -- --channel stable --dry-run" % ASK,
        None,
        B,
        "matches no AskUserQuestion answer",
    ),
    (
        "entry: stable by module with a proven ASKED",
        "%s %s rediacc_ci.release.local --channel stable" % (ASK, PY),
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "entry: stable by module, no ASKED",
        "%s rediacc_ci.release.local --channel stable --dry-run" % PY,
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "entry: stable channel before the separator",
        "%s npm run release:local --channel stable" % ASK,
        TR,
        B,
        "names no --channel edge",
    ),
    # ------------------------------------------------------------- the entry: a branch release asks, its dry run stays free
    ("entry: branch release, no ASKED", BRANCH, None, B, "carries no RELEASE_ASKED=ASKED:"),
    (
        "entry: branch release, proven ASKED",
        "%s %s" % (ASK, BRANCH),
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "entry: branch release, ASKED matching no answer",
        "%s %s" % (ASK_ELSEWHERE, BRANCH),
        TR,
        B,
        "matches no AskUserQuestion answer",
    ),
    ("entry: branch release, dry run", BRANCH + " --dry-run", None, A, "!BLOCKED"),
    (
        "entry: branch release, dry run before the separator",
        "npm run release:local --dry-run -- --channel edge --workers-only --branch-release",
        None,
        B,
        "release:local --branch-release",
    ),
    (
        "entry: branch release by module, no ASKED",
        "%s rediacc_ci.release.local --channel edge --workers-only --branch-release" % PY,
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "entry: branch release by module, proven ASKED",
        "%s %s rediacc_ci.release.local --channel edge --workers-only --branch-release" % (ASK, PY),
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "entry: branch release inside the devbox",
        "%s %s" % (DEVBOX, BRANCH),
        None,
        B,
        "--branch-release",
    ),
    # ------------------------------------------------------------- the ASKED proof, on a stable CLI promote
    ("stable: proven ASKED", "%s %s" % (ASK, PROMOTE), TR, A, "admitted by RELEASE_ASKED"),
    ("stable: no ASKED", PROMOTE, None, B, "carries no RELEASE_ASKED"),
    (
        "stable: ASKED with no transcript",
        "%s %s" % (ASK, PROMOTE),
        None,
        B,
        "matches no AskUserQuestion",
    ),
    (
        "stable: ASKED matching no answer",
        "%s %s" % (ASK_ELSEWHERE, PROMOTE),
        TR,
        B,
        "matches no AskUserQuestion",
    ),
    (
        "stable: ASKED without the Z",
        "RELEASE_ASKED=ASKED:2026-01-01T00:00 %s" % PROMOTE,
        TR,
        B,
        "is not ASKED",
    ),
    (
        "stable: ASKED as prose, not the variable",
        "%s # ASKED:2026-01-01T00:00Z" % PROMOTE,
        TR,
        B,
        "carries no RELEASE_ASKED",
    ),
    ("stable: ASKED exported first", "export %s; %s" % (ASK, PROMOTE), TR, A, "admitted"),
    (
        "stable: ASKED carried through the devbox",
        "%s %s %s" % (ASK, DEVBOX, PROMOTE),
        TR,
        A,
        "admitted",
    ),
    # ------------------------------------------------------------- a stable dispatch asks, its dry run is free (PLAN-retire-nightlies-and-mentions G2)
    (
        "dispatch: stable by file, no ASKED",
        STABLE_RUN,
        None,
        B,
        "a dispatch of cd-release-stable.yml",
    ),
    (
        "dispatch: stable with force, no ASKED",
        STABLE_RUN + " -f force=true",
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "dispatch: stable by display name, no ASKED",
        "gh workflow run 'CD - Release to Stable' --ref main",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: stable by display name in another case",
        "gh workflow run 'cd - release to stable'",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: stable by workflow path",
        "gh workflow run .github/workflows/cd-release-stable.yml",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: --repo before the verb",
        "gh workflow -R o/r run cd-release-stable.yml",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: fields before the workflow",
        "gh workflow run -f force=true --ref main cd-release-stable.yml",
        None,
        B,
        "the stable promotion",
    ),
    ("dispatch: stable, dry run", STABLE_RUN + " -f dry_run=true", None, A, "!BLOCKED"),
    (
        "dispatch: stable, dry run with force",
        STABLE_RUN + " --ref 1121-1 -f force=true -F dry_run=true",
        None,
        A,
        "!BLOCKED",
    ),
    ("dispatch: stable, dry run attached", STABLE_RUN + " -fdry_run=true", None, A, "!BLOCKED"),
    ("dispatch: stable, dry run long", STABLE_RUN + " --raw-field=dry_run=true", None, A, ""),
    (
        "dispatch: stable, dry run overridden by a later field",
        STABLE_RUN + " -f dry_run=true -f dry_run=false",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: stable, dry run not exactly true",
        STABLE_RUN + " -f dry_run=yes",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: stable, inputs on stdin",
        'echo \'{"dry_run":"true"}\' | %s --json -f dry_run=true' % STABLE_RUN,
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: stable, proven ASKED",
        "%s %s" % (ASK, STABLE_RUN),
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "dispatch: stable, ASKED matching no answer",
        "%s %s" % (ASK_ELSEWHERE, STABLE_RUN),
        TR,
        B,
        "matches no AskUserQuestion answer",
    ),
    ("dispatch: stable inside bash -c", "bash -c '%s'" % STABLE_RUN, None, B, "stable promotion"),
    (
        "dispatch: a numeric workflow id asks",
        "gh workflow run 123456",
        None,
        B,
        "an id this guard cannot resolve",
    ),
    ("dispatch: ci.yml is untouched", "gh workflow run ci.yml --ref main", None, A, "!BLOCKED"),
    (
        "dispatch: another workflow's dry_run is untouched",
        "gh workflow run ops-local-release-assist.yml -f dry_run=false",
        None,
        A,
        "!BLOCKED",
    ),
    ("dispatch: listing workflows", "gh workflow list", None, A, "!BLOCKED"),
    (
        "dispatch: viewing the stable workflow",
        "gh workflow view cd-release-stable.yml",
        None,
        A,
        "",
    ),
    ("dispatch: help on the stable dispatch", STABLE_RUN + " --help", None, A, "!BLOCKED"),
    ("dispatch: prose naming it", "echo 'gh workflow run cd-release-stable.yml'", None, A, ""),
    (
        "dispatch: the REST endpoint, no ASKED",
        "gh api repos/o/r/actions/workflows/cd-release-stable.yml/dispatches -f ref=main",
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: the REST endpoint, dry run",
        (
            "gh api -X POST repos/o/r/actions/workflows/cd-release-stable.yml/dispatches "
            "-f ref=main -F 'inputs[dry_run]=true'"
        ),
        None,
        A,
        "!BLOCKED",
    ),
    (
        "dispatch: the REST endpoint, body from a file",
        (
            "gh api repos/o/r/actions/workflows/cd-release-stable.yml/dispatches --input b.json "
            "-F 'inputs[dry_run]=true'"
        ),
        None,
        B,
        "the stable promotion",
    ),
    (
        "dispatch: the REST endpoint by id",
        "gh api repos/o/r/actions/workflows/987/dispatches -f ref=main",
        None,
        B,
        "an id this guard cannot resolve",
    ),
    (
        "dispatch: the REST endpoint of ci.yml",
        "gh api repos/o/r/actions/workflows/ci.yml/dispatches -f ref=main",
        None,
        A,
        "!BLOCKED",
    ),
    (
        "dispatch: reading the stable workflow's runs",
        "gh api repos/o/r/actions/workflows/cd-release-stable.yml/runs",
        None,
        A,
        "!BLOCKED",
    ),
    # ------------------------------------------------------------- wrangler: a shared region config free, bench refused for its module, any other config asked
    (
        "wrangler deploy",
        "npx wrangler deploy",
        None,
        B,
        "on wrangler.toml (no shared region Worker's config)",
    ),
    (
        "wrangler deploy on a shared region config",
        "npx wrangler deploy --config wrangler.eu.toml",
        None,
        A,
        "!BLOCKED",
    ),
    (
        "review 01df8032.2: wrangler deploy on ./wrangler.eu.toml is the bare name",
        "npx wrangler deploy --config ./wrangler.eu.toml",
        None,
        A,
        "!BLOCKED",
    ),
    (
        "wrangler deploy on a shared region config, with an ASKED",
        "%s npx wrangler deploy --config wrangler.eu.toml" % ASK,
        TR,
        A,
        "!admitted",
    ),
    (
        "wrangler deploy on a proxy region config by path",
        "npx wrangler deploy -c workers/proxy/wrangler.asia.toml",
        None,
        A,
        "",
    ),
    (
        "wrangler rollback on a shared region config",
        "npx wrangler rollback -c wrangler.us.toml",
        None,
        A,
        "",
    ),
    (
        "wrangler deploy on a config outside the region set, no ASKED",
        "npx wrangler deploy --config wrangler.dev.toml",
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "wrangler deploy on a config outside the region set, proven ASKED",
        "%s npx wrangler deploy --config wrangler.dev.toml" % ASK,
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "wrangler deploy on a region-shaped config of no region",
        "npx wrangler deploy --config wrangler.mars.toml",
        None,
        B,
        "carries no RELEASE_ASKED",
    ),
    (
        "wrangler deploy on a retired edge config",
        "npx wrangler --config wrangler.edge-eu.toml deploy",
        None,
        B,
        "no shared region Worker's config",
    ),
    ("wrangler publish", "npx wrangler publish", None, B, "wrangler publish"),
    ("wrangler versions deploy", "npx wrangler versions deploy", None, B, "versions deploy"),
    (
        "wrangler deploy on the bench config",
        "npx wrangler deploy --config=wrangler.bench-eu.toml",
        None,
        B,
        "deploys through its module",
    ),
    (
        "wrangler deploy on the bench config, proven ASKED",
        "%s npx wrangler deploy -c wrangler.bench-eu.toml" % ASK,
        TR,
        B,
        "deploys through its module",
    ),
    (
        "wrangler deploy on a preview config",
        "npx wrangler deploy -c wrangler.preview-12.toml",
        None,
        B,
        "deploys through its module",
    ),
    (
        "wrangler deploy by path under cd",
        "cd workers/www && ./node_modules/.bin/wrangler deploy",
        None,
        B,
        "wrangler deploy",
    ),
    (
        "wrangler deploy under bws_env in the devbox",
        "%s env %s bash -c 'cd workers/www && npx wrangler deploy'" % (DEVBOX, BWS),
        None,
        B,
        "wrangler deploy",
    ),
    (
        "wrangler deploy through docker exec",
        "docker exec -u vscode box bash -lc 'npx wrangler deploy'",
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy of mta-sts is a wrangler deploy",
        "npm --prefix workers/mta-sts run deploy",
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy of mta-sts after cd",
        "cd workers/mta-sts && npm run deploy",
        None,
        B,
        "wrangler deploy",
    ),
    (
        "wrangler deploy on a region config in an arbitrary dir, no ASKED",
        "npx wrangler deploy --config /srv/bench-preview/wrangler.eu.toml",
        None,
        B,
        "no shared region Worker's config",
    ),
    (
        "wrangler deploy on a region config in an arbitrary dir, with an ASKED",
        "%s npx wrangler deploy --config /srv/bench-preview/wrangler.eu.toml" % ASK,
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "wrangler deploy on a region config under a bench-named dir",
        "npx wrangler deploy --config /srv/bench-preview/workers/account/wrangler.eu.toml",
        None,
        A,
        "!BLOCKED",
    ),
    (
        "wrangler deploy on a config whose name holds bench inside a word",
        "%s npx wrangler deploy -c wrangler.workbench.toml" % ASK,
        TR,
        A,
        "admitted by RELEASE_ASKED",
    ),
    (
        "wrangler deploy on the bench config by full path",
        "%s npx wrangler deploy -c /srv/x/workers/proxy/wrangler.bench-eu.toml" % ASK,
        TR,
        B,
        "deploys through its module",
    ),
    (
        "wrangler pages deploy",
        "npx wrangler pages deploy dist --project-name site",
        None,
        B,
        "wrangler pages deploy",
    ),
    ("wrangler pages publish", "npx wrangler pages publish dist", None, B, "pages publish"),
    ("wrangler pages project list", "npx wrangler pages project list", None, A, ""),
    ("wrangler pages deploy --help", "npx wrangler pages deploy --help", None, A, ""),
    ("wrangler deploy --help", "npx wrangler deploy --help", None, A, ""),
    ("wrangler deploy dry run", "npx wrangler deploy --dry-run --outdir /tmp/x", None, A, ""),
    ("the proxy dry-run npm script", "npm --prefix workers/proxy run dry-run", None, A, ""),
    (
        "npm run deploy -w by workspace name",
        "cd %s && npm run deploy -w @fx/site" % WS,
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy --workspace= by name, after another",
        "cd %s && npm run deploy -w @fx/lib --workspace=@fx/site" % WS,
        None,
        B,
        "wrangler deploy",
    ),
    ("npm run deploy -w by path", "npm --prefix %s run deploy -w sites/a" % WS, None, B, "deploy"),
    (
        "npm run deploy -w by name under a glob-special project path",
        "cd '%s' && npm run deploy -w @fx/site" % WS_GLOBBY,
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy --workspaces under a glob-special project path",
        "cd '%s' && npm run deploy --workspaces" % WS_GLOBBY,
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy -w the echo workspace under a glob-special path",
        "cd '%s' && npm run deploy -w @fx/lib" % WS_GLOBBY,
        None,
        A,
        "",
    ),
    (
        "npm run deploy across every workspace",
        "cd %s && npm run deploy --workspaces" % WS,
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy across a parent dir of workspaces",
        "cd %s && npm run deploy -w sites" % WS,
        None,
        B,
        "wrangler deploy",
    ),
    (
        "npm run deploy -w a workspace whose deploy only echoes",
        "cd %s && npm run deploy -w @fx/lib" % WS,
        None,
        A,
        "",
    ),
    ("npm run deploy at a root with no deploy", "cd %s && npm run deploy" % WS, None, A, ""),
    ("wrangler tail", "npx wrangler tail www", None, A, ""),
    ("wrangler d1 migrations list", "npx wrangler d1 migrations list DB --remote", None, A, ""),
    ("wrangler deployments list", "npx wrangler deployments list", None, A, ""),
    # ------------------------------------------------------------- gh release
    ("gh release create", "gh release create v1.2.3 --notes x", None, B, "gh release create"),
    ("gh release upload", "gh release upload v1.2.3 a.tgz", None, B, "gh release upload"),
    ("gh release edit", "gh release edit v1.2.3 --draft=false", None, B, "gh release edit"),
    ("gh release delete", "gh release delete v1.2.3 --yes", None, B, "gh release delete"),
    (
        "gh release create with -R first",
        "gh release -R %s create v1.2.3" % GH_REPO,
        None,
        B,
        "gh release create",
    ),
    ("gh release view", "gh release view v1.2.3", None, A, ""),
    ("gh release create --help", "gh release create --help", None, A, ""),
    (
        "gh release create, --help taken as the notes",
        "gh release create v1.2.3 --notes --help",
        None,
        B,
        "gh release create",
    ),
    (
        "gh release create, --help after a whole --notes=x",
        "gh release create v1.2.3 --notes=x --help",
        None,
        A,
        "",
    ),
    ("gh release list", "gh release list", None, A, ""),
    ("gh workflow run", "gh workflow run ci.yml", None, A, ""),
    # ------------------------------------------------------------- tag pushes
    ("push a v tag", "git push origin v1.2.3", None, B, "release tag `v1.2.3`"),
    ("push refs/tags/v", "git push origin refs/tags/v1.2.3", None, B, "release tag"),
    (
        "force-push a v tag by refspec",
        "git push origin +v1.2.3:refs/tags/v1.2.3",
        None,
        B,
        "release tag",
    ),
    ("delete a v tag by refspec", "git push origin :refs/tags/v1.2.3", None, B, "release tag"),
    ("delete a v tag by --delete", "git push --delete origin v1.2.3", None, B, "release tag"),
    ("push every tag", "git push --tags origin", None, B, "--tags"),
    ("push a mirror", "git push --mirror origin", None, B, "--mirror"),
    ("push a submodule v tag", "git -C private/renet push origin v0.9.1", None, B, "release tag"),
    ("push a v tag pattern", "git push origin 'refs/tags/v*'", None, B, "release tag"),
    (
        "push a branch with --follow-tags",
        "git push --follow-tags origin 1023-1",
        None,
        B,
        "--follow-tags",
    ),
    (
        "push main to gitlab with --follow-tags beside another ref",
        "git push gitlab refs/heads/main:refs/heads/main 1023-1 --follow-tags",
        None,
        B,
        "--follow-tags",
    ),
    (
        "the GitLab mirror push of main with --follow-tags",
        "git push gitlab refs/heads/main:refs/heads/main --follow-tags",
        None,
        A,
        "",
    ),
    ("the mirror push, main:main", "git push gitlab main:main --follow-tags", None, A, ""),
    ("push the branch, --no-follow-tags", "git push --no-follow-tags origin 1023-1", None, A, ""),
    ("push the branch", "git push origin 1023-1", None, A, ""),
    (
        "push a branch named v-ish under refs/heads",
        "git push origin HEAD:refs/heads/vendor-sync",
        None,
        A,
        "",
    ),
    ("dry-run a v tag push", "git push --dry-run origin v1.2.3", None, A, ""),
    ("a local tag", "git tag v1.2.3", None, A, ""),
    ("fetch tags", "git fetch --tags origin", None, A, ""),
    # ------------------------------------------------------------- docker
    ("docker push", "docker push %s/renet:1.2.3" % IMAGE_REGISTRY, None, B, "docker push"),
    (
        "docker image push",
        "docker image push %s/rdc:1.2.3" % IMAGE_REGISTRY,
        None,
        B,
        "docker image push",
    ),
    (
        "docker manifest push",
        "docker manifest push %s/rdc:1.2.3" % IMAGE_REGISTRY,
        None,
        B,
        "docker manifest push",
    ),
    ("sudo docker push", "sudo docker push %s/rdc:1.2.3" % IMAGE_REGISTRY, None, B, "docker push"),
    ("buildx build --push", "docker buildx build --push -t ghcr.io/x:1 .", None, B, "--push"),
    ("docker build --push", "docker build --push -t ghcr.io/x:1 .", None, B, "--push"),
    (
        "buildx registry output",
        "docker buildx build --output type=registry -t ghcr.io/x:1 .",
        None,
        B,
        "--push",
    ),
    (
        "buildx imagetools create",
        "docker buildx imagetools create -t ghcr.io/x:latest ghcr.io/x:1",
        None,
        B,
        "imagetools create",
    ),
    (
        "buildx registry output, attached -o",
        "docker buildx build -otype=registry -t x .",
        None,
        B,
        "--push",
    ),
    ("buildx registry output, -o=", "docker buildx build -o=type=registry .", None, B, "--push"),
    (
        "buildx registry output, bundled -qo",
        "docker buildx build -qotype=registry .",
        None,
        B,
        "push",
    ),
    (
        "buildx image output push=true",
        "docker buildx build -otype=image,push=true .",
        None,
        B,
        "push",
    ),
    ("buildx --push=true", "docker buildx build --push=true -t x .", None, B, "--push"),
    ("buildx --push=false", "docker buildx build --push=false -t x .", None, A, ""),
    ("buildx attached docker output", "docker buildx build -otype=docker -t x .", None, A, ""),
    ("buildx tag bundle ahead of o", "docker buildx build -totype=registry .", None, A, ""),
    ("docker compose push", "docker compose push", None, B, "docker compose push"),
    (
        "docker compose push with -f and -p",
        "docker compose -f compose.yml -p proj push web",
        None,
        B,
        "compose push",
    ),
    ("docker compose publish", "docker compose publish ghcr.io/x/app:1", None, B, "publish"),
    ("docker-compose push", "docker-compose push", None, B, "docker-compose push"),
    ("docker compose build --push", "docker compose build --push", None, B, "build --push"),
    ("docker compose build", "docker compose build", None, A, ""),
    ("docker compose pull", "docker compose -p proj pull", None, A, ""),
    ("docker compose push --help", "docker compose push --help", None, A, ""),
    ("docker push --help", "docker push --help", None, A, ""),
    (
        "buildx --push, --help taken as the tag",
        "docker buildx build --push -t --help .",
        None,
        B,
        "--push",
    ),
    ("buildx --push --help", "docker buildx build --push --help", None, B, "--push"),
    ("buildx --help", "docker buildx build --help", None, A, ""),
    ("docker build", "docker build -t x .", None, A, ""),
    ("buildx build --load", "docker buildx build --load -t x .", None, A, ""),
    ("docker pull", "docker pull %s/renet:1.2.3" % IMAGE_REGISTRY, None, A, ""),
    ("buildx imagetools inspect", "docker buildx imagetools inspect ghcr.io/x:1", None, A, ""),
    # ------------------------------------------------------------- publish modules: every Worker deploy free, the CLI's stable promote asked, entry steps refused
    (
        "the skill's www deploy in the devbox",
        "%s env %s bash -c 'npm run build:packages && "
        "PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_www'" % (DEVBOX, BWS),
        None,
        A,
        "",
    ),
    ("deploy_bench is free", "%s rediacc_ci.ops.deploy_bench" % PY, None, A, ""),
    (
        "deploy_account eu",
        "%s rediacc_ci.deploy.deploy_account --region eu" % PY,
        None,
        A,
        "!BLOCKED",
    ),
    (
        "deploy_account eu --target production",
        "%s rediacc_ci.deploy.deploy_account --region eu --target production" % PY,
        None,
        A,
        "",
    ),
    (
        "deploy_account us --target stable",
        "%s rediacc_ci.deploy.deploy_account --region us --target stable" % PY,
        None,
        A,
        "",
    ),
    (
        "deploy_account eu, with an ASKED it does not need",
        "%s %s rediacc_ci.deploy.deploy_account --region eu" % (ASK, PY),
        TR,
        A,
        "!admitted",
    ),
    ("deploy_www is free", WWW, None, A, "!BLOCKED"),
    (
        "account_secrets_local eu",
        "%s rediacc_ci.deploy.account_secrets_local --region eu --target stable" % PY,
        None,
        A,
        "",
    ),
    (
        "deploy_proxy --target bench",
        "%s rediacc_ci.deploy.deploy_proxy --target bench" % PY,
        None,
        A,
        "",
    ),
    (
        "deploy_proxy eu",
        "%s rediacc_ci.deploy.deploy_proxy --target stable --region eu" % PY,
        None,
        A,
        "",
    ),
    (
        "deploy_proxy with no target",
        "%s rediacc_ci.deploy.deploy_proxy --region eu" % PY,
        None,
        A,
        "",
    ),
    (
        "console_executor eu",
        "%s rediacc_ci.deploy.console_executor --enable --target stable --region eu" % PY,
        None,
        A,
        "",
    ),
    (
        "account secrets for a region Worker",
        "WORKER_NAME=account-eu %s %s" % (PY, ACCT_SECRETS),
        None,
        A,
        "",
    ),
    (
        "account secrets with no target on the line",
        "%s %s" % (PY, ACCT_SECRETS),
        None,
        A,
        "",
    ),
    (
        "www secrets",
        "WORKER_NAME=www %s rediacc_ci.deploy.set_www_worker_secrets" % PY,
        None,
        A,
        "",
    ),
    (
        "preview secrets are never stable",
        "WORKER_NAME=pr-12-www %s rediacc_ci.deploy.set_preview_worker_secrets" % PY,
        None,
        A,
        "",
    ),
    (
        "a Worker deploy beside an unasked stable promote",
        "%s rediacc_ci.deploy.deploy_account --region eu && %s" % (PY, PROMOTE),
        None,
        B,
        "promote_r2_to_stable (stable)",
    ),
    (
        "promote_r2_to_stable, proven ASKED",
        "%s %s rediacc_ci.deploy.promote_r2_to_stable" % (ASK, PY),
        TR,
        A,
        "admitted",
    ),
    (
        "upload_to_r2 by script path",
        "python3 .ci/rediacc_ci/deploy/upload_to_r2.py",
        None,
        B,
        "a step of the release entry",
    ),
    (
        "write_release_sentinel from .ci",
        "cd .ci && python3 -m rediacc_ci.deploy.write_release_sentinel",
        None,
        B,
        "a step of the release entry",
    ),
    (
        "a release step under bws_env",
        "%s %s rediacc_ci.release.tag_submodules" % (BWS, PY),
        None,
        B,
        "tag_submodules",
    ),
    (
        # bws_env exec reads its own options up to `--` and exits 2 at the first other word (.ci/rediacc_ci/core/bws_env.py _exec_verb), so with no separator the tail never runs (review 2e939f2a.3).
        "bws_env exec with no separator runs nothing",
        "%s rediacc_ci.core.bws_env exec --profile p npx wrangler deploy" % PY,
        None,
        A,
        "",
    ),
    (
        # Setting a Worker's secrets publishes no release; `_bind` only copies bound store names (finding 2a0d9191).
        "_bind wrapping set_www_worker_secrets",
        "%s rediacc_ci.release.local _bind --spec 'A > B' -- %s rediacc_ci.deploy.set_www_worker_secrets"
        % (PY, PY),
        None,
        A,
        "",
    ),
    (
        "_bind wrapping a stable promote",
        "%s rediacc_ci.release.local _bind --spec 'A > B' -- %s rediacc_ci.deploy.promote_r2_to_stable"
        % (PY, PY),
        None,
        B,
        "promote_r2_to_stable",
    ),
    (
        "_bind wrapping an R2 release upload",
        "%s rediacc_ci.release.local _bind --spec 'A > B' -- %s rediacc_ci.deploy.upload_to_r2"
        % (PY, PY),
        None,
        B,
        "a step of the release entry",
    ),
    (
        "_bind wrapping a wrangler deploy of a bench config",
        "%s rediacc_ci.release.local _bind --spec 'A > B' -- npx wrangler deploy -c wrangler.bench-eu.toml"
        % PY,
        None,
        B,
        "wrangler",
    ),
    (
        # `_bind` with no `--` has no CMD to judge, so it falls through to the bare entry run, which names no --channel (review 47b1278b.1).
        "_bind with no -- separator is judged as a bare entry run",
        "%s rediacc_ci.release.local _bind --spec 'A > B'" % PY,
        None,
        B,
        "names no --channel edge",
    ),
    (
        "release module with no channel and no _bind",
        "%s rediacc_ci.release.local --dry-run" % PY,
        None,
        B,
        "names no --channel edge",
    ),
    (
        "a release step with a proven ASKED",
        "%s %s rediacc_ci.release.create_github_release" % (ASK, PY),
        TR,
        B,
        "a step of the release entry",
    ),
    ("--help on a publish module", "%s rediacc_ci.deploy.upload_to_r2 --help" % PY, None, A, ""),
    (
        "--help taken as a hand parser's value",
        "%s rediacc_ci.deploy.upload_to_r2 --channel --help" % PY,
        None,
        B,
        "upload_to_r2",
    ),
    (
        "--help on a module that takes no argv",
        "%s rediacc_ci.deploy.promote_r2_to_stable --help" % PY,
        None,
        B,
        "(stable)",
    ),
    (
        "--help on deploy_account, a free module whose parser stores it as a key",
        "%s rediacc_ci.deploy.deploy_account --region eu --help" % PY,
        None,
        A,
        "",
    ),
    (
        "--help on an argparse module",
        "%s rediacc_ci.deploy.deploy_proxy --target stable --help" % PY,
        None,
        A,
        "",
    ),
    ("an npm gate naming a deploy package", "npm run check:ci-proxy-configs", None, A, ""),
    ("pytest naming a module", "python3 -m pytest -k rediacc_ci.deploy.deploy_www", None, A, ""),
    ("reading a module", "sed -n 1,20p .ci/rediacc_ci/deploy/deploy_www.py", None, A, ""),
    # ------------------------------------------------------------- mentions are not runs
    ("echo of a publish verb", "echo 'wrangler deploy && gh release create v1'", None, A, ""),
    ("grep for a publish verb", "grep -rn 'docker push' .github", None, A, ""),
    (
        "a commit message naming verbs",
        "git commit -m 'drop docker push and wrangler deploy' -- a.txt",
        None,
        A,
        "",
    ),
    # ------------------------------------------------------------- the release clone
    ("redirect into the clone", "echo x > %s/a.txt" % CLONE, None, B, "redirect into"),
    (
        "absolute redirect into the clone",
        "echo x >> %s/%s/a.txt" % (REPO, CLONE),
        None,
        B,
        "redirect into",
    ),
    ("tee into the clone", "echo x | tee %s/a.txt" % CLONE, None, B, "release clone"),
    (
        "sed -i in the clone",
        "sed -i s/a/b/ %s/package.json" % CLONE,
        None,
        B,
        "-i on the release clone",
    ),
    ("cp onto the clone", "cp /tmp/a %s/a" % CLONE, None, B, "onto the release clone"),
    ("mv onto the clone", "mv /tmp/a %s/a" % CLONE, None, B, "release clone"),
    ("mv out of the clone", "mv %s/a /tmp/a" % CLONE, None, B, "mv on the release clone"),
    ("rm in the clone", "rm -rf %s" % CLONE, None, B, "rm on the release clone"),
    ("mkdir the clone", "mkdir -p %s" % CLONE, None, B, "mkdir"),
    ("touch in the clone", "touch %s/a" % CLONE, None, B, "touch"),
    ("chmod the clone", "chmod -R u+w .ci/cache/release", None, B, "chmod"),
    ("ln into the clone", "ln -s /tmp/x %s/x" % CLONE, None, B, "release clone"),
    ("xargs feeds rm the clone", "echo %s | xargs rm -rf" % CLONE, None, B, "rm"),
    ("a redirect after cd into the clone", "cd %s && echo x > a" % CLONE, None, B, "redirect"),
    ("git checkout in the clone", "git -C %s checkout -- ." % CLONE, None, B, "git checkout"),
    (
        "git -C chain into the clone",
        "git -C .ci/cache -C release/abc commit -m x",
        None,
        B,
        "git commit inside",
    ),
    (
        "git --git-dir naming the clone",
        "git --git-dir=%s/.git commit -m x" % CLONE,
        None,
        B,
        "git commit inside",
    ),
    (
        "git --work-tree naming the clone",
        "git --work-tree %s commit -m x" % CLONE,
        None,
        B,
        "git commit inside",
    ),
    (
        "git commit after cd into the clone",
        "cd %s && git commit -m x" % CLONE,
        None,
        B,
        "git commit inside",
    ),
    ("git clone into the release dir", "git clone . %s" % CLONE, None, B, "release clone"),
    (
        "python -c writing the clone",
        "python3 -c \"open('%s/a','w').write('x')\"" % CLONE,
        None,
        B,
        "python3 code",
    ),
    # Class sweep of the store-path follower fix (3ff4168524, 30f6d0551a): a clone path built a component at a time. `shellscan.python_holds` tested one literal at a time, so each write row was allowed (rc 0) before `python_fold` joined the components.
    (
        "python heredoc writing the clone, a path object split into components",
        "python3 - <<'EOF'\nimport pathlib\n(pathlib.Path('r') / '.ci' / 'cache' / 'release' / 'a').write_text('x')\nEOF",
        None,
        B,
        "python3 code",
    ),
    (
        "python heredoc writing the clone, spaces and quotes around each slash",
        "python3 - <<'EOF'\nimport pathlib\n(pathlib.Path( 'r' ) /'.ci'/  \"cache\" / 'release' / 'a').write_text('x')\nEOF",
        None,
        B,
        "python3 code",
    ),
    (
        "python heredoc writing the clone, split across variables",
        "python3 - <<'EOF'\nimport pathlib\nroot = pathlib.Path('r')\nx = '.ci'\ny = 'cache'\n(root / x / y / 'release' / 'a').write_text('x')\nEOF",
        None,
        B,
        "python3 code",
    ),
    (
        "python heredoc reading the clone, a path object split into components",
        "python3 - <<'EOF'\nimport pathlib\nprint((pathlib.Path('r') / '.ci' / 'cache' / 'release' / 'a').read_text())\nEOF",
        None,
        A,
        "",
    ),
    (
        "python heredoc writing a sibling cache directory, split into components",
        "python3 - <<'EOF'\nimport pathlib\n(pathlib.Path('r') / '.ci' / 'cache' / 'other' / 'a').write_text('x')\nEOF",
        None,
        A,
        "",
    ),
    (
        "python heredoc writing the clone",
        "python3 - <<'EOF'\nimport pathlib\npathlib.Path('%s/a').write_text('x')\nEOF" % CLONE,
        None,
        B,
        "python3 code",
    ),
    (
        "python writing after cd into the clone",
        "cd %s && python3 -c \"open('a','w')\"" % CLONE,
        None,
        B,
        "writes inside",
    ),
    ("sh -c redirect into the clone", "sh -c 'echo x > %s/a'" % CLONE, None, B, "redirect into"),
    ("cat in the clone", "cat %s/package.json" % CLONE, None, A, ""),
    ("ls the release dir", "ls -la .ci/cache/release", None, A, ""),
    ("grep the clone", "grep -rn x %s" % CLONE, None, A, ""),
    ("git status in the clone", "git -C %s status --porcelain" % CLONE, None, A, ""),
    (
        "git -C chain leaving the clone",
        "git -C .ci/cache/release/abc -C /tmp commit -m x",
        None,
        A,
        "",
    ),
    ("git --git-dir read in the clone", "git --git-dir=%s/.git log -1" % CLONE, None, A, ""),
    ("git log after cd into the clone", "cd %s && git log -1" % CLONE, None, A, ""),
    ("cp out of the clone", "cp %s/a /tmp/a" % CLONE, None, A, ""),
    (
        "python reading the clone",
        "python3 -c \"print(open('%s/a').read())\"" % CLONE,
        None,
        A,
        "",
    ),
    ("find in the release dir", "find .ci/cache/release -name package.json", None, A, ""),
    ("du the release dir", "du -sh .ci/cache/release", None, A, ""),
    ("echo naming the clone", "echo 'see .ci/cache/release/'", None, A, ""),
    (
        "the gates module writes the clone",
        "%s rediacc_ci.release.local_gates --clone %s" % (PY, CLONE),
        None,
        A,
        "",
    ),
    ("a sibling cache dir", "echo x > .ci/cache/releases-old/a", None, A, ""),
]

RINGS = "%s rediacc_ci.release.rings_run --version 1.2.3" % PY
COMPANY = "--company acme --company-id c0000abcd --region eu --company-domain example.test"
# The Enterprise ring runner and a real company's Worker (box K2 of agent/plans/PLAN-enterprise-isolation.md): bench, dry run and help are free, a real company's release needs the proven ask.
CASES.extend(
    [
        ("rings: real company, no ASKED", RINGS, None, B, "a real Enterprise company's release"),
        (
            "rings: real company, proven ASKED",
            "%s %s" % (ASK, RINGS),
            TR,
            A,
            "admitted by RELEASE_ASKED",
        ),
        (
            "rings: real company, ASKED matching no answer",
            "%s %s" % (ASK_ELSEWHERE, RINGS),
            TR,
            B,
            "matches no AskUserQuestion",
        ),
        ("rings: bench run", RINGS + " --bench", None, A, "!BLOCKED"),
        (
            "rings: bench run with a planted failure",
            RINGS + " --bench --plant-failure c0000abcd --pause-minutes 1",
            None,
            A,
            "",
        ),
        ("rings: dry run of a real release", RINGS + " --dry-run", None, A, ""),
        ("rings: help", "%s rediacc_ci.release.rings_run --help" % PY, None, A, ""),
        (
            "rings: resume of a real company",
            RINGS + " --resume 1.2.3 --company c0000abcd",
            None,
            B,
            "real Enterprise company's release",
        ),
        ("rings: --bench after the separator", RINGS + " -- --bench", None, B, "real Enterprise"),
        ("rings: --bench=false", RINGS + " --bench=false", None, B, "real Enterprise"),
        ("rings: real release under bws_env", "%s %s" % (BWS, RINGS), None, B, "real Enterprise"),
        ("rings: bench under bws_env", "%s %s --bench" % (BWS, RINGS), None, A, ""),
        (
            "rings: run.sh enterprise release, real",
            "./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "rings: run.sh enterprise release --bench",
            "./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        ("rings: run.sh enterprise list", "./run.sh enterprise list", None, A, ""),
        (
            "rings: bash ./run.sh enterprise release, real",
            "bash ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review 01df8032.1: bash -o pipefail ./run.sh enterprise release, real",
            "bash -o pipefail ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review 01df8032.1 control: bash -o pipefail ./run.sh enterprise release --bench",
            "bash -o pipefail ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash -eo pipefail ./run.sh enterprise release, real",
            "bash -eo pipefail ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash -eo pipefail ./run.sh enterprise release --bench",
            "bash -eo pipefail ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review 77c5fd2a.1: bash -oe pipefail ./run.sh enterprise release, real",
            "bash -oe pipefail ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review 77c5fd2a.1 control: bash -oe pipefail ./run.sh enterprise release --bench",
            "bash -oe pipefail ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review 77c5fd2a.1: bash -ouo pipefail nounset ./run.sh enterprise release, real",
            "bash -ouo pipefail nounset ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review 77c5fd2a.1 control: bash -ouo pipefail nounset ./run.sh enterprise list",
            "bash -ouo pipefail nounset ./run.sh enterprise list",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash -euo pipefail ./run.sh enterprise release, real",
            "bash -euo pipefail ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash -euo pipefail ./run.sh enterprise release --bench",
            "bash -euo pipefail ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash +o pipefail ./run.sh enterprise release, real",
            "bash +o pipefail ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash +o pipefail ./run.sh enterprise release --bench",
            "bash +o pipefail ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash -O extglob ./run.sh enterprise release, real",
            "bash -O extglob ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash -O extglob ./run.sh enterprise release --bench",
            "bash -O extglob ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash +O extglob ./run.sh enterprise release, real",
            "bash +O extglob ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash +O extglob ./run.sh enterprise release --bench",
            "bash +O extglob ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash --rcfile /tmp/rc ./run.sh enterprise release, real",
            "bash --rcfile /tmp/rc ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash --rcfile /tmp/rc ./run.sh enterprise release --bench",
            "bash --rcfile /tmp/rc ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "review d36a2709.1/.2: bash --init-file /tmp/rc ./run.sh enterprise release, real",
            "bash --init-file /tmp/rc ./run.sh enterprise release --version 1.2.3",
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "review d36a2709.1/.2 control: bash --init-file /tmp/rc ./run.sh enterprise release --bench",
            "bash --init-file /tmp/rc ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        (
            "rings: bash -x ./run.sh enterprise release --bench",
            "bash -x ./run.sh enterprise release --version 1.2.3 --bench",
            None,
            A,
            "",
        ),
        ("rings: bash ./run.sh enterprise list", "bash ./run.sh enterprise list", None, A, ""),
        (
            "rings: package enterprise release, real",
            "%s rediacc_ci enterprise release --version 1.2.3" % PY,
            None,
            B,
            "real Enterprise company's release",
        ),
        (
            "rings: package enterprise release --bench",
            "%s rediacc_ci enterprise release --version 1.2.3 --bench" % PY,
            None,
            A,
            "",
        ),
        (
            "company: deploy_account for a real company, no ASKED",
            "%s rediacc_ci.deploy.deploy_account %s --account-config x" % (PY, COMPANY),
            None,
            B,
            "a real Enterprise company's Worker",
        ),
        (
            "company: deploy_account for a bench company",
            "%s rediacc_ci.deploy.deploy_account %s --company-bench" % (PY, COMPANY),
            None,
            A,
            "!BLOCKED",
        ),
        (
            "company: deploy_proxy --company= spelling",
            "%s rediacc_ci.deploy.deploy_proxy --company=acme --region eu" % PY,
            None,
            B,
            "--company",
        ),
        (
            "company: console_executor for a real company, proven ASKED",
            "%s %s rediacc_ci.deploy.console_executor --enable %s" % (ASK, PY, COMPANY),
            TR,
            A,
            "admitted by RELEASE_ASKED",
        ),
    ]
)

# Generated from the guard's own tables, so a module added there is covered here without an edit: every entry step is refused bare, every stable module needs the ask and is admitted with a proven one.
CASES.extend(
    (
        "bare -m %s" % module.rsplit(".", 1)[-1],
        "%s %s" % (PY, module),
        None,
        B,
        "a step of the release entry",
    )
    for module in G.STEP_MODULES
)
CASES.extend(
    ("bare -m %s" % module.rsplit(".", 1)[-1], "%s %s" % (PY, module), None, B, "(stable)")
    for module in G.STABLE_MODULES
)
CASES.extend(
    (
        "asked -m %s" % module.rsplit(".", 1)[-1],
        "%s %s %s" % (ASK, PY, module),
        TR,
        A,
        "admitted by RELEASE_ASKED",
    )
    for module in G.STABLE_MODULES
)


def _declares_dry_run(module):
    source = (REPO / ".ci" / pathlib.Path(*module.split("."))).with_suffix(".py")
    return source.is_file() and '"--dry-run"' in source.read_text(encoding="utf-8")


# --dry-run on a publish module passes when the module's own source declares it; otherwise the run is judged as if the flag were absent (a Worker module is free either way, every other bare run is refused).
CASES.extend(
    (
        "-m %s --dry-run (declared: %s)" % (module.rsplit(".", 1)[-1], _declares_dry_run(module)),
        "%s %s --dry-run" % (PY, module),
        None,
        not _declares_dry_run(module) and module not in G.WORKER_MODULES,
        "",
    )
    for module in G.PUBLISH_MODULES
)

BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "import ast\n"
    "cut = [n for n in ast.parse(src).body if isinstance(n, ast.Assign)"
    " and any(isinstance(t, ast.Name) and t.id in ('DEFECT', 'MUTANTS') for t in n.targets)]\n"
    "outside = '\\n'.join(l for i, l in enumerate(src.split('\\n'), 1)"
    " if not any(n.lineno <= i <= (n.end_lineno or n.lineno) for n in cut))\n"
    "assert outside.count(old) == 1, 'the mutant must name exactly one span outside its"
    " declaration: %%r' %% (old,)\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def run(command, transcript_path, broken=None):
    """(blocked, stderr) of one payload through the dispatcher, or through a copy of the guard with `broken` planted."""
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(REPO))
    env.pop("RELEASE_ASKED", None)
    doc = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(REPO)}
    if transcript_path:
        doc["transcript_path"] = transcript_path
    if broken:
        argv = [
            sys.executable,
            "-c",
            BROKEN_RUNNER % (str(HERE.parent.parent), str(GUARD), broken, str(GUARD)),
        ]
    else:
        argv = [sys.executable, DISPATCH, STEM]
    proc = _harness.run(
        argv,
        input=json.dumps(doc),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(REPO),
    )
    if proc.returncode not in (0, 2):
        raise SystemExit(
            "%s runner crashed (rc %d): %s"
            % ("broken" if broken else "guard", proc.returncode, proc.stderr[-1200:])
        )
    return proc.returncode == 2, proc.stderr


def verdict_ok(want, needle, got, err):
    if needle.startswith("!"):
        return got == want and needle[1:] not in err
    return got == want and (not needle or needle in err)


fails = 0
blocked = 0
for name, command, tr, want, needle in CASES:
    got, err = run(command, tr)
    blocked += got
    ok = verdict_ok(want, needle, got, err)
    fails += not ok
    print(
        "%-62s want=%-8s got=%-8s %s"
        % (
            name[:62],
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok:
        print("    needle %r; stderr: %s" % (needle, err.strip().splitlines()[:6]))

print()
CONTROLS = [("DEFECT", G.DEFECT), *sorted(G.MUTANTS.items())]
# The case each control must flip, so a control cannot pass on an unrelated refusal.
MUST_FLIP = {
    "DEFECT": "wrangler deploy",
    "asked-always-true": "stable: ASKED matching no answer",
    "channel-before-separator": "entry: channel before the separator",
    "any-channel-admitted": "entry: stable channel",
    "stable-entry-free": "entry: stable channel, dry run",
    "branch-release-free": "entry: branch release, no ASKED",
    "branch-release-dry-run-ignored": "entry: branch release, dry run",
    "unshared-config-unasked": "wrangler deploy on a config outside the region set, no ASKED",
    "region-config-asked": "wrangler deploy on a shared region config",
    "region-list-ignored": "wrangler deploy on a region-shaped config of no region",
    "worker-module-asked": "deploy_account eu",
    "tag-push-ignored": "push a v tag",
    "release-dir-ignored": "rm in the clone",
    "module-no-channel-says-npm": "entry by module, no channel: the reason names no npm",
    "config-path-judged-whole": "wrangler deploy on a region config under a bench-named dir",
    "follow-tags-ignored": "push a branch with --follow-tags",
    "workspace-name-ignored": "npm run deploy -w by workspace name",
    "short-output-ignored": "buildx registry output, attached -o",
    "compose-push-ignored": "docker compose push",
    "pages-ignored": "wrangler pages deploy",
    "help-taken-as-value": "buildx --push, --help taken as the tag",
    "help-undeclared": "--help on a module that takes no argv",
    "workspace-glob-through-path": "npm run deploy -w by name under a glob-special project path",
    "rings-bench-asked": "rings: bench run",
    "rings-real-free": "rings: real company, no ASKED",
    "company-worker-free": "company: deploy_account for a real company, no ASKED",
    "company-bench-ignored": "company: deploy_account for a bench company",
    "run-sh-enterprise-ignored": "rings: run.sh enterprise release, real",
    "interpreter-run-sh-ignored": "rings: bash ./run.sh enterprise release, real",
    "region-dir-ignored": "wrangler deploy on a region config in an arbitrary dir, no ASKED",
    "bind-verb-unwrapped": "_bind wrapping a stable promote",
    "package-enterprise-ignored": "rings: package enterprise release, real",
    "stable-dispatch-free": "dispatch: stable by file, no ASKED",
    "dispatch-dry-run-ignored": "dispatch: stable, dry run",
    "dispatch-display-name-ignored": "dispatch: stable by display name, no ASKED",
    "dispatch-json-stdin-trusted": "dispatch: stable, inputs on stdin",
    "dispatch-last-field-ignored": "dispatch: stable, dry run overridden by a later field",
    "dispatch-api-ignored": "dispatch: the REST endpoint, no ASKED",
    "workflow-repo-before-verb": "dispatch: --repo before the verb",
}
# A control passes when the planted copy breaks its case's verdict: the refusal flips to allowed, the admission to refused, or the named reason goes missing.
for label, mutant in CONTROLS:
    must = MUST_FLIP[label]
    command, tr, want, needle = next((c, t, w, nd) for nm, c, t, w, nd in CASES if nm == must)
    got, err = run(command, tr, broken=mutant)
    if verdict_ok(want, needle, got, err):
        fails += 1
        print("*** FAIL *** %s control: planted %r; %r still passes" % (label, mutant[1], must))
    else:
        print(
            "%s control: planted %r; %r broke (got %s)"
            % (label, mutant[1], must, "BLOCKED" if got else "allowed")
        )

print()
# THE STABLE SELECTOR SET (review 1c35b2e6.1-.3): the name read from the workflow file and the recorded name, always both; the recorded name alone when the file is missing or is not UTF-8. A non-UTF-8 file raised UnicodeDecodeError out of every `gh workflow run` the guard judged.
_RECORDED = G.STABLE_WORKFLOW_NAME.casefold()
for label, content in (
    ("renamed file", b"name: Stable Promote\non: workflow_dispatch\n"),
    ("non-UTF-8 file", b"name: \xff\xfe Stable\non: workflow_dispatch\n"),
    ("missing file", None),
):
    root = pathlib.Path(tempfile.mkdtemp(prefix="stable-name-", dir=RUN_TMP))
    if content is not None:
        (root / ".github" / "workflows").mkdir(parents=True)
        (root / G.STABLE_WORKFLOW_REL).write_bytes(content)
    try:
        got_names = G._stable_workflow_names(root)
    except (OSError, ValueError) as exc:
        got_names = "raised %s" % type(exc).__name__
    want_names = {_RECORDED, "stable promote"} if label == "renamed file" else {_RECORDED}
    ok = got_names == want_names
    fails += not ok
    print(
        "%-62s %s"
        % ("stable selector names: %s" % label, "ok" if ok else "*** FAIL *** got %r" % got_names)
    )

print()
if len(CASES) < 100 or blocked < 40 or len(CASES) - blocked < 40:
    fails += 1
    print("*** FAIL *** the suite shrank: %d case(s), %d refused" % (len(CASES), blocked))
print(
    "FAILURES: %d  (%d case(s): %d refused, %d admitted; %d control(s))"
    % (fails, len(CASES), blocked, len(CASES) - blocked, len(CONTROLS))
)
sys.exit(1 if fails else 0)

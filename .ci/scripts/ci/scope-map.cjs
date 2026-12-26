// The path-to-module classification table for the CI scope engine, plus the pure classify() that applies it. PURE on purpose: no network, no git, no GitHub API, and no fs beyond reading .ci/config/proof-tiers.json once at load for the renet areas. Everything context-dependent (the workflow closure) is computed by the caller and passed in, so this file is a lookup table that a unit test can exercise offline in milliseconds.
//
// THE ONE RULE THAT MATTERS: every ambiguous case resolves to FULL CI. A false full run costs 70 minutes; a false reduced run merges untested code. So the table only names paths whose job surface is actually known, and everything
// else falls through to `unclassified:<path>` = full. A new top-level tree, a
// new package, a new submodule: all full until someone classifies them here.
//
// Design source: docs/ci-overhaul/02-v1-economics.md B1/B2 and the Wave B edge-case matrix (cases 17-24 are implemented here; the case number is cited at each site). This chunk is deliberately consumer-free: nothing in CI reads these outputs yet, so landing it cannot change CI behaviour.

'use strict';

// The renet areas come from .ci/config/proof-tiers.json, the map vm:check and the VM push guard read (agent/plans/PLAN-renet-change-test-triggers.md Design item 3). It is read ONCE at load, like a table literal: classify() itself still performs no I/O. A map that is PRESENT but names a CI job outside VM_E2E_JOB_KEYS (or is otherwise malformed) throws at load, the same shape as validateJobSurfaces. A map that is ABSENT (a copy of this directory without .ci/config, as two gate fixtures make) resolves
// the ambiguity the way THE ONE RULE above says: no area narrows anything, every renet path selects every VM job, and each renet reason line carries `areas-unavailable` so the degradation is visible in the plan. The CI job that runs this engine checks out the whole tree, so there the map is always present.
const PROOF_TIERS_REL = '../../config/proof-tiers.json';
let PROOF_TIERS = null;
let AREA_MAP_ERROR = null;
try {
  PROOF_TIERS = require(PROOF_TIERS_REL);
} catch (e) {
  if (e?.code !== 'MODULE_NOT_FOUND') throw e;
  AREA_MAP_ERROR = `${PROOF_TIERS_REL} not found`;
}

// --------------------------------------------------------------------------- Modules. A module is a subtree with a known job surface. Submodules are modules too: the gitlink path (`private/renet`) and any expanded content path under it (`private/renet/pkg/x.go`) classify identically, so the pointer bump and the later compare-API expansion land in the same bucket.
// ---------------------------------------------------------------------------
const KNOWN_MODULES = [
  'docs', // repo docs, .claude/.vscode, root README-likes
  'www', // packages/www
  'cli', // packages/cli
  'shared', // packages/shared (consumed by cli, www, account)
  'provisioning', // packages/provisioning (VM boot for the E2E bridge)
  'e2e', // packages/e2e-tests
  'json', // packages/json (repo templates)
  'workers', // workers/ (Cloudflare workers: preview + smoke surface)
  'tutorials', // .ci/tutorials scripts + the www tutorial docs that order them
  'devcontainer', // .devcontainer (built by build-docker-fast, no test surface)
  // Quality-gate sources under scripts/, minus the subsets a gated job actually EXECUTES (the carve-outs above the scripts-gates rule). A ZERO-JOB module, like docs and devcontainer: no JOB_SURFACES entry names it, so it pulls nothing into scope. That is correct rather than lazy -- every consumer of these files is a quality lane, and quality lanes carry no run_* gate at
  // all (ci-quality.yml contains zero `run_` references, so the engine cannot turn one off even if a rule tried). Deliberately NOT reusing `docs`: a future edit that gives docs a job surface must not silently drag the gate sources with it.
  'gates',
  // The tracked agent working-notes root: agent/<session-prefix>/STATE.md, agent/RULES.md, agent/PLAN-*.md, and the /handoff program suites under agent/programs/<slug>/. A ZERO-JOB module for the same reason as docs and gates: nothing in this tree is an input to any build, test or gate, so no JOB_SURFACES entry names it.
  //
  // It gets its OWN module rather than reusing `docs` for the reason the gates entry above states: a future edit that gives docs a job surface must not silently drag an unrelated tree in with it.
  //
  // Without a rule here this tree would be `unclassified` = FULL CI, and
  // STATE.md is rewritten many times in a single session -- exactly the shape that makes a false full run expensive rather than merely conservative.
  'agent',
  'renet', // private/renet submodule
  'account', // private/account submodule
  'elite', // private/elite submodule
  'homebrew-tap', // private/homebrew-tap submodule
  'ai-lab', // private/ai-lab submodule
];

// Root files that shape every job's environment: the npm tree (lockfile is the setup-workspace cache key for EVERY job, VM/E2E legs included), the build
// configs, the gate allowlists, the submodule set itself. Any of these => full.
// Exact basenames, matched only at the repo root.
const ROOT_MANIFESTS = new Set([
  '.ci-trigger',
  '.dockerignore',
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  '.gitmodules',
  '.npmrc',
  '.syncpackrc-reasons.json',
  '.syncpackrc.json',
  'Dockerfile',
  'biome.json',
  'css-custom-data.json',
  'knip.jsonc',
  'package-lock.json',
  'package.json',
  'rdc.sh',
  'regions.json',
  'run.sh',
  'tsconfig.json',

  // THE FIFTEEN ALLOW/BLOCK LISTS ARE GONE FROM HERE, and deliberately: W4 P2 moved them out of the repository root into `.ci/policy/`, so their names no longer match anything at the root and listing them would be a set that can never fire. Their classification is unchanged -- `.ci/policy/<name>` is
  // caught by the `ci-harness` rule below (matchPrefix('.ci/') => full), so a
  // change to any of them still forces a full round. Only the REASON string moved with them, from `root-manifest:<name>` to `harness:.ci/policy/<name>`, which is what .ci/rediacc_ci/tests/gates/test_gate_scope_engine.py pins.
  //
  // `.ci-trigger` STAYS, above, and is the one member of that family still here: it is not policy (no entries, no BLOCKER lines, no parser) and its whole semantic is the root gesture `touch .ci-trigger` forcing a full round, which only works if a human can find it at the root. .ci/policy/README.md section 3 records that decision.
]);

// Root files that are prose, not build inputs.
const ROOT_DOCS = new Set(['CLAUDE.md', 'LICENSE', 'README.md']);

// Submodule gitlink paths (from .gitmodules) -> module name.
const SUBMODULES = {
  'private/renet': 'renet',
  'private/account': 'account',
  'private/elite': 'elite',
  'private/homebrew-tap': 'homebrew-tap',
  'private/ai-lab': 'ai-lab',
};

// ---------------------------------------------------------------------------
// The rule table. First match wins; a rule either names modules or forces full with a reason prefix. Order is load-bearing where prefixes nest (.ci/scripts/lib before .ci, tutorial docs before packages/www). ---------------------------------------------------------------------------

// matchPrefix('a/') matches 'a/x' but never 'ab/x'; matchExactOrPrefix('a') matches 'a' itself (a gitlink) and 'a/x' (expanded submodule content).
const matchPrefix = (prefix) => (p) => p.startsWith(prefix);
const matchExactOrPrefix = (base) => (p) => p === base || p.startsWith(`${base}/`);

// Tutorial docs order and populate the ops tutorial-sequence job (.ci/tutorials/run-sequence.sh derives its list from these files), so they carry the tutorials module ON TOP of being www content.
const TUTORIAL_DOC_RE = /^packages\/www\/src\/content\/docs\/[^/]+\/tutorial-/;

const RULES = [
  // Case 23: .ci/scripts/lib is sourced by ~150 scripts across every lane. A change here invalidates everything; distinct reason so the test can pin it apart from the generic harness bucket.
  { name: 'ci-lib', match: matchPrefix('.ci/scripts/lib/'), full: 'ci-lib' },

  // Tutorial runner scripts: consumed only by the ops tutorial-sequence job.
  { name: 'ci-tutorials', match: matchPrefix('.ci/tutorials/'), modules: ['tutorials'] },

  // The rest of .ci is harness: build/test/release scripts whose per-subtree job surface is not yet mapped. Conservative full; refining this into a per-subtree map (with a gate cross-checking workflow references) is a later, separately-tested step.
  { name: 'ci-harness', match: matchPrefix('.ci/'), full: 'harness' },

  // Case 24: workflows. The closure is computed at RUNTIME by the caller (scope-engine.cjs walks `uses: ./.github/workflows/` from ci.yml), never by a name pattern: ci.yml calls cd-stage.yml, so a `cd-*` exclusion would wrongly drop a workflow that IS inside the CI closure. Both branches are full in v1; the distinct reasons keep the closure live and observable, and are the hook
  // for later precision on non-closure workflows.
  {
    name: 'workflows',
    match: matchPrefix('.github/workflows/'),
    full: (p, ctx) => (ctx.workflowClosure?.has(p) ? 'workflow-closure' : 'workflow-non-closure'),
  },

  // Composite actions (setup-workspace, app-token) run in nearly every job.
  { name: 'gh-harness', match: matchPrefix('.github/'), full: 'harness' },

  { name: 'tutorial-docs', match: (p) => TUTORIAL_DOC_RE.test(p), modules: ['www', 'tutorials'] },
  { name: 'www', match: matchPrefix('packages/www/'), modules: ['www'] },
  { name: 'cli', match: matchPrefix('packages/cli/'), modules: ['cli'] },
  { name: 'shared', match: matchPrefix('packages/shared/'), modules: ['shared'] },
  { name: 'provisioning', match: matchPrefix('packages/provisioning/'), modules: ['provisioning'] },
  { name: 'e2e', match: matchPrefix('packages/e2e-tests/'), modules: ['e2e'] },
  { name: 'json', match: matchPrefix('packages/json/'), modules: ['json'] },
  // A NEW packages/* directory deliberately has no rule: it falls through to
  // unclassified = full until it is mapped here (case 18).

  { name: 'workers', match: matchPrefix('workers/'), modules: ['workers'] },

  ...Object.entries(SUBMODULES).map(([base, mod]) => ({
    name: `submodule-${mod}`,
    match: matchExactOrPrefix(base),
    modules: [mod],
  })),
  // private/<anything else> falls through to unclassified = full: an added or
  // removed submodule (case 14 at the pointer level) must never skip anything.

  { name: 'docs', match: matchPrefix('docs/'), modules: ['docs'] },
  // The tracked agent working-notes root. matchPrefix('agent/') is a PREFIX, not a substring: `agents/x.md` or `agentic/x.md` still falls through to
  // unclassified = full, which is what keeps a new sibling tree from inheriting
  // this tree's zero-job answer by accident.
  { name: 'agent-notes', match: matchPrefix('agent/'), modules: ['agent'] },
  // .claude/.vscode cannot affect CI (the CI action restores .claude from origin/main regardless); editor metadata likewise.
  { name: 'agent-docs', match: matchPrefix('.claude/'), modules: ['docs'] },
  { name: 'vscode-docs', match: matchPrefix('.vscode/'), modules: ['docs'] },

  { name: 'devcontainer', match: matchPrefix('.devcontainer/'), modules: ['devcontainer'] },

  // Quality-gate sources and lint machinery.
  //
  // THE OLD COMMENT HERE GAVE THE WRONG REASON, and a conservative rule defended by a wrong reason is one that gets removed for bad reasons later. It said quality lanes "must stay immune to scoping by construction" and concluded `full`. Gate immunity is real but the engine already guarantees it independently: ci-quality.yml contains ZERO `run_` references, so no quality lane is
  // among the 19 keys the engine can switch off. A scripts/ rule cannot scope out a gate because gates are not scopeable at all.
  //
  // The load-bearing half was the second clause -- "these also feed hooks and dev flows whose surface is unmapped" -- so the surface was mapped (2026-08-06, tracing execution rather than reading names). The subsets a gated job reaches are carved out below, and the rest becomes a zero-job module.
  //
  // scripts/ci/*.cjs are EXECUTED by gated jobs: ci-quality.yml runs `node scripts/ci/write-shard-receipt.cjs` on every sharded lane,. A delta touching only one of them changes what those jobs do, so it forces full CI like scripts-license-gen.
  { name: 'scripts-ci', match: matchExactOrPrefix('scripts/ci'), full: 'harness' },

  // The local gate runner is EXECUTED by a gated job: ops-housekeeping.yml's gate-costs-capture runs `scripts/ci-runner/run.ts --quick --jobs 1 --sched slots --json` (8670cdc00), and its budget-check job reads scripts/ci-runner/gates.lock.json, so a delta touching only the runner changes what that job measures.
  { name: 'scripts-ci-runner', match: matchExactOrPrefix('scripts/ci-runner'), full: 'harness' },

  // The GATE BINDER, which is executed by a gated job and also WRITES ci-quality.yml. It is the one file under scripts/ that both runs as a gate and generates the workflow other gates are stepped from, so a delta touching only it changes what every lane runs. check:ci-scope-scripts-reachability caught it as 'reduced'.
  { name: 'scripts-gate-bind', match: matchPrefix('scripts/gate-bind.ts'), full: 'harness' },
  {
    name: 'scripts-gen-manifest',
    match: (p) => p === 'scripts/gen/gen-manifest.ts',
    full: 'harness',
  },

  // The E2E dependency probe's analysis step (spec W T2.12): ct-e2e-probe.yml's aggregate job runs it over the probe legs' results, so a delta touching only it changes that gated job's output.
  {
    name: 'scripts-e2e-probe-edges',
    match: matchPrefix('scripts/ci-runner/e2e-probe-edges.ts'),
    full: 'harness',
  },

  // The shape-duplication SEED, and it must force full CI for a reason that is easy to get backwards. The seed is not an input the gate reads for reference -- it IS the gate's baseline: every hash in it is a shape the gate has agreed to stay silent about. A delta touching only the seed is therefore a delta that CHANGES WHAT THE GATE ENFORCES, and under 'reduced' it would skip the
  // very job that runs check:ci-shape-duplication. Seeding a shape and never running the gate that honours it is exactly how a baseline stops describing anything real.
  {
    name: 'scripts-shape-seed',
    match: matchPrefix('scripts/data/shape-duplication-seed.json'),
    full: 'harness',
  },

  // Runs INSIDE the executable build (rediacc_ci.build.prepare_cli_assets, reached from build_cli_executables) and its output ships in the CLI binary. A throw reds the ungated build job, but a silently-WRONG credits file is only caught by install_methods/package_tests, which ARE gated.
  {
    name: 'scripts-license-gen',
    match: (p) => p === 'scripts/gen/generate-third-party-licenses.ts',
    full: 'harness',
  },

  // Referenced from .github/workflows and executed by gated jobs (check:ci-scope-scripts-reachability named all three as 'reduced').
  {
    name: 'scripts-docs-proof-cli',
    match: (p) => p === 'scripts/docs-proof/cli.ts',
    full: 'harness',
  },
  // Executed by the scheduled ops-rule-registry-semantic.yml, so a delta touching only it changes what that job judges.
  {
    name: 'scripts-rule-registry-semantic',
    match: (p) => p === 'scripts/ops/rule-registry-semantic.ts',
    full: 'harness',
  },
  // The tofu provider pins script and its data snapshot feed the pins freshness jobs in .github/workflows, so a delta touching only them changes what those jobs read.
  {
    name: 'scripts-tofu-provider-pins',
    match: (p) =>
      p === 'scripts/pins/tofu-provider-pins.ts' ||
      matchPrefix('scripts/pins/data/tofu-providers')(p),
    full: 'harness',
  },

  {
    name: 'scripts-shard-receipt',
    match: (p) => p === 'scripts/ci/write-shard-receipt.cjs',
    full: 'harness',
  },

  // The docs-proof CLI and the tofu provider pin tool plus its data are EXECUTED by workflow jobs: quality-docs-proof.yml runs `scripts/docs-proof/cli.ts --triage`, and tofu-provider-refresh.yml runs `scripts/pins/tofu-provider-pins.ts --lock` and diffs scripts/pins/data/tofu-providers. A delta touching only one of them changes what those jobs do.
  {
    name: 'scripts-docs-proof-cli',
    match: (p) => p === 'scripts/docs-proof/cli.ts',
    full: 'harness',
  },
  {
    name: 'scripts-tofu-provider-pins',
    match: (p) =>
      p === 'scripts/pins/tofu-provider-pins.ts' ||
      matchPrefix('scripts/pins/data/tofu-providers')(p),
    full: 'harness',
  },

  // Everything else under scripts/: the check-* gates, their shared libs and data snapshots, the local ci-runner, and operator tooling. Traced 2026-08-06: nothing here is reachable from any of the 18 scoped keys.
  { name: 'scripts-gates', match: matchPrefix('scripts/'), modules: ['gates'] },
  { name: 'eslint-harness', match: matchPrefix('eslint-rules/'), full: 'harness' },
  { name: 'compose-harness', match: matchPrefix('compose/'), full: 'harness' },

  { name: 'root-docs', match: (p) => ROOT_DOCS.has(p), modules: ['docs'] },
  { name: 'root-manifest', match: (p) => ROOT_MANIFESTS.has(p), full: 'root-manifest' },
];

// --------------------------------------------------------------------------- Job surfaces: which modules each scoped job consumes. The eventual consumer derives run_<job> from these; nothing reads them yet. Keys are the future run_* names.
//
// migration-test is DELIBERATELY absent: it stays unconditional (edge case 26, and the standing comment in ct-tests.yml explains why it must run on the exact path that deploys migrations).
//
// The 8 VM/E2E jobs check out with `submodules: true` and run setup-workspace, so their surface includes packages/shared, packages/provisioning and every submodule pointer (verified against ct-tests.yml). package-lock.json is in
// their surface too, via ROOT_MANIFESTS => full: a lockfile change runs
// everything, which is how that dependency is honoured. ---------------------------------------------------------------------------
const VM_E2E_SURFACE = [
  'cli',
  'shared',
  'provisioning',
  'e2e',
  'json',
  'renet',
  'account',
  'elite',
  'homebrew-tap',
];

const VM_E2E_JOB_KEYS = [
  'e2e_workers',
  'e2e_ceph',
  'e2e_ceph_workers',
  'e2e_k8s',
  'e2e_k8s_ceph',
  'e2e_k8s_multinode',
  'e2e_migrate',
  'e2e_backup_browse_at',
  'fork_isolation',
];

const JOB_SURFACES = {
  unit: ['shared', 'cli', 'www', 'provisioning', 'e2e', 'json', 'workers'],
  ...Object.fromEntries(VM_E2E_JOB_KEYS.map((k) => [k, VM_E2E_SURFACE])),
  renet: ['renet'],
  // The licensing enforcement leg builds renet from source and drives cmd/renet, so renet is its whole surface. Its own harness (.ci/scripts/private/ license-e2e.sh and license-mint/) lives under .ci/, which already forces full CI, so it needs no separate module.
  license_enforcement: ['renet'],
  account_e2e: ['account', 'shared'],
  // The drills leg runs `./run.sh drill universe` + `drill transfer` + `drill backup`: the CLI's own config resolution (`packages/cli`), the shared
  // package both it and the account server build against, and a live
  // `./run.sh account dev` gateway (`private/account`) the assertions log in to. `drill backup` additionally drives the chunk store through that same gateway, so it needs no module the other two do not already pull in.
  //
  // The drills' OWN source (.ci/rediacc_ci/drills/) is not a module: it lives under `.ci/`, which already forces full CI, so an edit to a drill always runs this leg. Same shape as license_enforcement's harness under `.ci/`.
  //
  // `www` is DELIBERATELY ABSENT even though `account_dev` starts the Astro dev server from packages/www and exits non-zero if it does not come up. A www change cannot change what these drills ASSERT (config isolation, per-config tokens, config-storage seed/offline/fail-closed): it can only break the harness. Carrying www here would run a ~15-minute leg on every marketing or i18n
  // PR, which is the single most common change shape in this repo. The accepted cost: a www change that breaks `astro dev` while still building clean would surface as a red drills leg on the NEXT cli/account PR. `renet` is here because of `drill backup`: the chunk engine, the restore path and the prune reclaim all live in private/renet, and the drill that exercises them was NOT
  // triggered by a change to them. A drill that cannot be reached by an edit to the thing it tests is a gate that only fires by coincidence.
  drills: ['cli', 'shared', 'account', 'renet'],
  ops: ['cli', 'shared', 'provisioning', 'json', 'renet', 'account', 'tutorials'],
  elite_run: ['elite', 'renet'],
  update_flow: ['cli', 'shared', 'json', 'renet'],
  package_tests: ['cli', 'shared', 'json', 'renet'],
  install_methods: ['cli', 'shared', 'json', 'renet', 'homebrew-tap'],
};

// A surface naming a module the table cannot produce is rot that silently never matches, i.e. a job that can never re-enter scope. Throw at load.
function validateJobSurfaces(surfaces, knownModules) {
  const known = new Set(knownModules);
  for (const [job, mods] of Object.entries(surfaces)) {
    for (const mod of mods) {
      if (!known.has(mod)) {
        throw new Error(`JOB_SURFACES.${job} names unknown module '${mod}'`);
      }
    }
  }
}
validateJobSurfaces(JOB_SURFACES, KNOWN_MODULES);

// --------------------------------------------------------------------------- Renet areas. A renet change used to select all nine VM jobs, because the module is the whole submodule. The areas of proof-tiers.json split it: an EXPANDED renet path (`private/renet/pkg/kube/x.go`) selects only the VM jobs its areas name, while the bare gitlink (`private/renet`, which the CI diff carries only when the scope engine cannot expand it: expandRenetGitlink in scope-engine.cjs turns a bump into its changed renet paths
// once ci.yml fetches the submodule's history) and a renet runtime path in no area still select every VM job. A test file or doc under renet (the map's `exclude`) selects no VM job: it changes no deployed binary, and the `renet` key, which runs the Go tests, is still selected through the module. Non-VM keys that consume `renet` are untouched.
//
// The glob grammar is the Owns grammar rediacc_ci.proof.surfaces reads (wl_planconc.expand_braces then glob_regex): `{a,b}` expands, `**` spans segments, `*` and `?` stay inside one. A character class is refused here rather than half-supported; .ci/rediacc_ci/tests/proof/test_scope_map_areas.py checks this reading against the Python one on every tracked renet path.
const RENET_PREFIX = 'private/renet/';

function expandBraces(glob) {
  const open = glob.indexOf('{');
  if (open === -1) return [glob];
  let depth = 0;
  let close = -1;
  const cuts = [];
  for (let i = open; i < glob.length; i++) {
    const c = glob[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    } else if (c === ',' && depth === 1) cuts.push(i);
  }
  if (close === -1) throw new Error(`an unbalanced '{' in ${glob}`);
  const parts = [];
  let from = open + 1;
  for (const cut of [...cuts, close]) {
    parts.push(glob.slice(from, cut));
    from = cut + 1;
  }
  const head = glob.slice(0, open);
  const tail = glob.slice(close + 1);
  return parts.flatMap((p) => expandBraces(head + p + tail));
}

function globRegex(glob) {
  if (/[[\]]/.test(glob))
    throw new Error(`a character class is not supported in area glob ${glob}`);
  const segs = glob.split('/');
  const body = segs
    .map((seg, n) => {
      const last = n === segs.length - 1;
      if (seg === '**') return last ? '.*' : '(?:[^/]*/)*';
      const s = seg
        .split('')
        .map((ch) => {
          if (ch === '*') return '[^/]*';
          if (ch === '?') return '[^/]';
          return ch.replace(/[.+^${}()|\\]/g, '\\$&');
        })
        .join('');
      return s + (last ? '' : '/');
    })
    .join('');
  return new RegExp(`^${body}$`);
}

function normaliseGlob(glob) {
  let g = glob.replace(/\/{2,}/g, '/');
  while (g.startsWith('./')) g = g.slice(2);
  if (g.endsWith('/')) g = `${g.replace(/\/+$/, '')}/**`;
  return g;
}

function loadRenetAreas(map, vmJobs) {
  const areas = map?.tiers?.vm?.areas;
  if (!areas || typeof areas !== 'object' || Object.keys(areas).length === 0) {
    throw new Error('proof-tiers.json tiers.vm.areas is empty: no renet path could select an area');
  }
  const known = new Set(vmJobs);
  const out = {};
  for (const [name, area] of Object.entries(areas)) {
    const globs = area?.globs;
    const jobs = area?.ci_jobs;
    if (!Array.isArray(globs) || globs.length === 0) throw new Error(`area ${name} has no globs`);
    if (!Array.isArray(jobs) || jobs.length === 0) throw new Error(`area ${name} names no ci_jobs`);
    for (const job of jobs) {
      if (!known.has(job))
        throw new Error(`area ${name} names ci job '${job}', not a VM/E2E job key`);
    }
    const regexes = globs.flatMap(expandBraces).map(normaliseGlob);
    for (const g of regexes) {
      if (!g.startsWith(RENET_PREFIX))
        throw new Error(`area ${name} glob ${g} leaves ${RENET_PREFIX}`);
    }
    out[name] = { regexes: regexes.map(globRegex), ciJobs: [...jobs] };
  }
  const exclude = (map.exclude || []).flatMap(expandBraces).map(normaliseGlob).map(globRegex);
  if (exclude.length === 0) throw new Error('proof-tiers.json exclude is empty');
  return { areas: out, exclude };
}

const RENET_AREAS = PROOF_TIERS ? loadRenetAreas(PROOF_TIERS, VM_E2E_JOB_KEYS) : null;

// renetAreasOf(path) -> { kind, areas }: `gitlink` (the bare pointer: every VM job), `excluded` (a test or doc: no VM job), `areas` (those areas' jobs), `unmapped` (a renet path in no area: every VM job), or `areas-unavailable` (the map is absent: every VM job). Only meaningful for a path the submodule-renet rule matched.
function renetAreasOf(p) {
  if (p === 'private/renet') return { kind: 'gitlink', areas: [] };
  if (!RENET_AREAS) return { kind: 'areas-unavailable', areas: [] };
  if (RENET_AREAS.exclude.some((rx) => rx.test(p))) return { kind: 'excluded', areas: [] };
  const areas = Object.entries(RENET_AREAS.areas)
    .filter(([, a]) => a.regexes.some((rx) => rx.test(p)))
    .map(([name]) => name);
  return areas.length > 0 ? { kind: 'areas', areas } : { kind: 'unmapped', areas: [] };
}

// The VM job keys the given areas name.
function areaJobs(areas) {
  return new Set(areas.flatMap((a) => RENET_AREAS?.areas[a]?.ciJobs || VM_E2E_JOB_KEYS));
}

// ---------------------------------------------------------------------------
// classify(paths, ctx) -> { modules, reasons, mode, full_reasons }
//
// paths: array of repo-relative path strings (already unquoted/normalized by
//   the caller; both sides of a rename appear as separate entries, and a
// deleted path is just a path: deletion is a change like any other, cases 19/20 live in the caller's parser). ctx.workflowClosure: Set of '.github/workflows/x.yml' paths reachable from
//   ci.yml. Optional; when absent every workflow classifies as non-closure,
// which is still full (fail-closed, only the reason degrades). ---------------------------------------------------------------------------
function classify(paths, ctx = {}) {
  const modules = new Set();
  const reasons = [];
  const fullReasons = [];
  // The renet areas the delta touches, and whether any renet path (the bare gitlink, a path in no area) needs every VM job.
  const renetAreas = new Set();
  let renetAll = false;

  // Case 22: an empty delta means the computation upstream failed, never that nothing changed. Full, not reduced.
  if (!paths || paths.length === 0) {
    return {
      modules,
      reasons,
      mode: 'full',
      full_reasons: ['empty-delta'],
      renet_areas: [],
      renet_all: true,
    };
  }

  for (const path of paths) {
    const rule = RULES.find((r) => r.match(path, ctx));
    if (!rule) {
      // Case 17: fail CLOSED. The single most important behaviour in the file.
      fullReasons.push(`unclassified:${path}`);
      continue;
    }
    if (rule.full) {
      const prefix = typeof rule.full === 'function' ? rule.full(path, ctx) : rule.full;
      fullReasons.push(`${prefix}:${path}`);
      continue;
    }
    for (const mod of rule.modules) modules.add(mod);
    if (rule.name === 'submodule-renet') {
      const { kind, areas } = renetAreasOf(path);
      if (kind !== 'areas' && kind !== 'excluded') renetAll = true;
      for (const a of areas) renetAreas.add(a);
      reasons.push(
        `${path} -> ${rule.modules.join(',')} [${kind}${areas.length ? `: ${areas.join(',')}` : ''}]`
      );
      continue;
    }
    reasons.push(`${path} -> ${rule.modules.join(',')}`);
  }

  return {
    modules,
    reasons,
    mode: fullReasons.length > 0 ? 'full' : 'reduced',
    full_reasons: fullReasons,
    renet_areas: [...renetAreas].sort((a, b) => Number(a > b) - Number(a < b)),
    renet_all: renetAll,
  };
}

// The run verdict of one VM/E2E job whose surface `hit` intersects the delta. Only a job reached through `renet` ALONE is narrowed, and only when every renet path was area-mapped or excluded: any other module in its surface (cli, shared, account...) keeps today's answer. `renet_all` missing (a classification built elsewhere) counts as true, so an unknown shape runs everything.
function vmJobVerdict(job, hit, classification) {
  if (hit.length !== 1 || hit[0] !== 'renet' || classification.renet_all !== false) {
    return { run: true, reason: `modules:${hit.join(',')}` };
  }
  const areas = classification.renet_areas || [];
  const naming = areas.filter((a) => areaJobs([a]).has(job));
  return naming.length > 0
    ? { run: true, reason: `modules:renet;areas:${naming.join(',')}` }
    : { run: false, reason: 'out-of-scope' };
}

// buildPlan(classification) -> the JSON plan --classify prints. In full mode every job runs; in reduced mode a job runs iff its surface intersects the touched modules.
function buildPlan(classification) {
  const { modules, reasons, mode, full_reasons } = classification;
  const jobs = {};
  for (const [job, surface] of Object.entries(JOB_SURFACES)) {
    if (mode === 'full') {
      jobs[job] = { run: true, reason: 'full' };
      continue;
    }
    const hit = surface.filter((mod) => modules.has(mod));
    if (hit.length === 0) {
      jobs[job] = { run: false, reason: 'out-of-scope' };
    } else if (VM_E2E_JOB_KEYS.includes(job)) {
      jobs[job] = vmJobVerdict(job, hit, classification);
    } else {
      jobs[job] = { run: true, reason: `modules:${hit.join(',')}` };
    }
  }
  return {
    engine: 'scope-engine/1',
    mode,
    modules: [...modules].sort((a, b) => Number(a > b) - Number(a < b)),
    reasons,
    full_reasons,
    jobs,
  };
}

module.exports = {
  KNOWN_MODULES,
  ROOT_MANIFESTS,
  ROOT_DOCS,
  SUBMODULES,
  RULES,
  JOB_SURFACES,
  VM_E2E_SURFACE,
  VM_E2E_JOB_KEYS,
  RENET_AREAS,
  AREA_MAP_ERROR,
  validateJobSurfaces,
  loadRenetAreas,
  renetAreasOf,
  areaJobs,
  globRegex,
  expandBraces,
  classify,
  buildPlan,
};

/**
 * policy-paths.ts -- the ONE place that knows where a suppression policy file lives.
 *
 * WHY THIS EXISTS
 * ---------------
 * Fifteen allow / block / exempt files sat at the repository root, and the code
 * that read them mostly hard-coded that root, some of it cwd-relative after a
 * `cd`. They moved to `.ci/policy/` in W4 P2 (see .ci/policy/README.md for the
 * predicate and the list). A move like that is only safe once there is a
 * single seam every reader goes through, because otherwise the move half-lands:
 * some readers follow, some do not, and the ones that do not read a file that is
 * no longer there -- which for every one of these mechanisms means "zero entries",
 * which reads exactly like "nothing is suppressed".
 *
 * THREE RULES, all of them deliberate refusals.
 *
 * 1. PURE JOIN, NO FILESYSTEM. policyPath() never calls stat, exists, or readdir.
 *    It answers the same string on a tree that has no `.ci` directory at all, so
 *    a caller's failure to find the file is the caller's own ENOENT, reported at
 *    the caller's own path, rather than this module quietly answering somewhere
 *    else. Proven by .ci/rediacc_ci/tests/gates/test_gate_policy_path.py against a fixture
 *    root containing nothing.
 *
 * 2. NO REGISTRY FILE. The valid names are the frozen array below, in source. A
 *    registry read at runtime would need its own path, which is the problem this
 *    module solves, one level up.
 *
 * 3. NO TRANSITION FALLBACK. There is exactly ONE location at a time, held in
 *    POLICY_DIR. A helper that tried the new location and fell back to the old
 *    one is precisely how a move half-lands and nobody notices: every reader
 *    keeps working, the gate stays green, and the two locations drift until a
 *    file exists in both with different contents. An unknown name THROWS, loudly,
 *    naming the valid set, rather than returning a plausible path that resolves
 *    to nothing.
 *
 * THE MOVE LANDED in W4 P2 as one edit here: POLICY_DIR went from '' to
 * '.ci/policy'. Nothing else in this module changed, and no caller that already
 * went through policyPath() changed at all.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** The repository root, derived from this module's own location (scripts/lib/). */
const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * The directory, relative to the repository root, that holds the policy files.
 *
 * '.ci/policy' since W4 P2, which is where all fifteen live. '' would mean the
 * repository root, where they lived until that move. It is a constant rather
 * than an environment variable on purpose: two locations that can both be live
 * at once is the failure mode rule 3 above exists to refuse.
 */
const POLICY_DIR = '.ci/policy';

/**
 * The names policyPath() will answer for: every suppression policy file that
 * moves into `.ci/policy/`.
 *
 * `.ci-trigger` is DELIBERATELY ABSENT and stays at the repository root. It is
 * not a policy file -- no entries, no BLOCKER lines, no parser anywhere in the
 * tree -- and its whole semantic is a root gesture a human performs by hand to
 * force a full CI round. .ci/policy/README.md records that decision and the
 * evidence for it.
 */
const POLICY_FILES = Object.freeze([
  '.actions-upgrade-blocklist',
  '.audit-allowlist',
  '.audit-prod-allowlist',
  '.ci-parity-exempt',
  '.cli-i18n-orphan-allowlist',
  '.dead-bash-allowlist',
  '.deps-upgrade-blocklist',
  '.devcontainer-upgrade-blocklist',
  '.e2e-coverage-allowlist',
  '.embed-assets-upgrade-blocklist',
  '.go-deps-upgrade-blocklist',
  // 2026-09-23. Read by a HOOK GUARD rather than a gate, which is a first here and is deliberate: block_host_toolchain_run.py routes a command into the devbox when the host lacks its toolchain, and the one thing that may excuse the host is a host-only interactive auth ceremony.
  // It goes through the seam anyway, because a reader that hardcodes the path is the reader the next move leaves behind, whichever language it happens to be written in.
  '.host-toolchain-exceptions',
  // W4-D1, CLOSED 2026-09-08. This name landed in the directory on 2026-09-07 with check:ci-language-policy and was NOT added here, so 16 dotfiles on disk faced 15 names for a day with nothing red: its gate reached it through a hardcoded literal instead of policyPath(), and a reader that bypasses the seam does not need the list to know the file exists, which is exactly why a stale
  // list is invisible. Both halves are fixed: the literal became policy_path() in W4 P4a, and check:ci-policy-inventory now asserts three-way set equality between this list, the Python one and the directory, so the same drift cannot recur silently.
  '.language-policy-allowlist',
  // 2026-10-14. The hold list of the toolchain and docker pins of .ci/config/pins.json, written by `npm run pins -- hold` and read by scripts/lib/pins/status.ts holdOf; check:ci-pin-freshness enforces its liveness in-gate (a line no leaf answers to is red).
  '.pins-upgrade-blocklist',
  '.plan-housekeeping-allowlist',
  '.profiler-coverage-allowlist',
  '.runner-advice-allowlist',
  '.unverified-download-allowlist',
  // D0, 2026-09-09. THE ONLY NON-DOTFILE AND THE ONLY .json IN THIS SET, and both are deliberate. It is a pinned MEASUREMENT of what the hook wiring costs, not a list of
  // exempted entries, so a name-per-line dotfile could not hold it; it is policy by the
  // README's four-part predicate all the same, because every number in it is a claim about the world that a change to .claude/settings.json can stop being true.
  'hook-exec-baseline.json',
  // 2026-10-01. The fourth .json, for the same reason as the three beside it: each entry is a small record (owner, reason, and exactly one of a re-checked blocker or a dated expiry), which a name-per-line dotfile could not carry. It excuses a blocklisted npm major past its 90-day deadline. Read only by scripts/gates/check-deps.ts, which enforces its liveness in-gate (expired, stale, dead).
  'deps-major-exceptions.json',
  // 2026-10-06, PLAN-fast-loop.md Part 1. Gates whose verdict moves without a tracked input moving (network, clock, history, untracked cache): the incremental pre-push receipt never carries them. Read by scripts/ci-runner/input-hash.ts (exemptIdsOf) and block_unverified_push's v2 check; each row needs a reason of at least 80 characters (test_gate_incremental_receipt.py).
  'carry-exempt.json',
  // 2026-09-21. A TABLE of permitted root and agent/ classes, one row per class with its own reason, which a name-per-line dotfile could not carry. Read only by .ci/rediacc_ci/quality/tree_shape.py.
  'tree-shape.json',
  // 2026-10-05, PLAN-prepush-full-cpu PF23/PF9. Two tables, each row with its own reason, which a name-per-line dotfile could not carry: the record paths a commit may touch without voiding a pre-push receipt (with the gates that read them), and the fixed parallel widths that stay fixed (network fan-outs, operator /r-ask 2026-10-05T07:23Z). Read by .ci/scripts/quality/check_record_paths.py and .claude/rediacc_hooks/guards/block_unverified_push.py.
  'record-paths.json',
  'fixed-widths.json',
  // 2026-11-17. A TABLE of test nodes allowed to run past the slow threshold, one row per node with its own reason, which a name-per-line dotfile could not carry. Read only by .ci/rediacc_ci/quality/pytest_slow_ratchet.py.
  'pytest-slow-allow.json',
  'pytest-impact.json',
  // 2026-11-27. The shrink-only legacy baseline of reggate debt (PLAN-reggate-debt-collection), a JSON object of `sigs` with a `BLOCKER:` reason, which a name-per-line dotfile could not carry. Read by .claude/hooks/stop/wl_reggate.py (legacy_rel) and, through it, .ci/rediacc_ci/quality/reggate_debt.py.
  'reggate-debt-legacy.json',
  // 2026-11-28. The shrink-only gate-contract baseline (PLAN-ciquick-gate-contract C1): whole-tree gates and over-budget gates, each with a `BLOCKER:` reason. Read by scripts/gates/check-gate-contract.ts and .claude/hooks/stop/wl_gatecontract.py.
  'gate-contract-baseline.json',
  // 2026-11-28. The shrink-only Cloudflare leftovers baseline (PLAN-cloud-inventory INV2): ids hashed on kind and name, one held set per direction, which a name-per-line dotfile could not carry; drained only by INV4. Read by .ci/rediacc_ci/housekeeping/cf_leftovers.py.
  'cf-leftovers-baseline.json',
  // 2026-11-29. The shrink-only deploy-inventory baseline (PLAN-cloud-inventory DI2): one row per missing matrix cell, unbound capability, unresolved reference or region literal, each id a hash of rule, subject and capability, which a name-per-line dotfile could not carry. Read by .ci/rediacc_ci/quality/deploy_inventory.py and .claude/hooks/stop/wl_deployinv.py.
  'deploy-inventory-baseline.json',
  // 2026-12-10. The import-order exemptions (review bc52d577.2): each biome.json organizeImports-off include the gate honours, with a reason held to the BLOCKER quality rules, which a name-per-line dotfile could not carry beside the glob. Read only by scripts/gates/check-import-order.ts, which enforces its liveness in-gate (an unlisted override, a missing reason and an entry no override answers to are red).
  'import-order-exemptions.json',
] as const);

type PolicyFileName = (typeof POLICY_FILES)[number];

const VALID = new Set<string>(POLICY_FILES);

/** True when `name` is one of the policy files this module will resolve. */
export function isPolicyFileName(name: string): name is PolicyFileName {
  return VALID.has(name);
}

/**
 * Absolute path of one policy file.
 *
 * @param name one of POLICY_FILES. Anything else throws.
 * @param root repository root to resolve against. Defaults to the real one;
 *             tests pass a fixture root, and the join is pure so the fixture
 *             need not contain anything at all.
 * @throws on an unknown name, naming the valid set. Refusing loudly is the
 *         point: a typo that returned `<root>/.audit-allowlst` would be read as
 *         an empty allowlist by every consumer here, which is indistinguishable
 *         from "nothing is suppressed".
 */
export function policyPath(name: string, root: string = REPO_ROOT): string {
  if (!VALID.has(name)) {
    throw new Error(
      `policyPath: "${name}" is not a known policy file.\n` +
        `  Known names (${POLICY_FILES.length}):\n` +
        POLICY_FILES.map((n) => `    ${n}`).join('\n') +
        `\n  Add the name to POLICY_FILES in scripts/lib/policy-paths.ts, and to the` +
        ` move list in .ci/policy/README.md, in the same change.`
    );
  }
  // Unconditional join: path.join(root, '', name) is path.join(root, name), so a POLICY_DIR of '' still resolves to the repository root without a branch that the compiler can prove dead against the literal above.
  return path.join(root, POLICY_DIR, name);
}

/** Absolute paths of every policy file, in POLICY_FILES order. */
function allPolicyPaths(root: string = REPO_ROOT): string[] {
  return POLICY_FILES.map((n) => policyPath(n, root));
}

// --------------------------------------------------------------------------- CLI, for callers that are not TypeScript.
//
// `.ci/rediacc_ci/tests/gates/test_gate_policy_path.py` drives this rather than generating an import snippet, and the phase-2 movers -- shell and Python gates that must not each re-derive where a policy file lives -- get the same answer here that the TS gates get from policyPath() above.
//
// It is also what keeps the module's EXPORT surface honest: only policyPath and isPolicyFileName are imported by other TypeScript, so only those two are exported. The name list, the directory and the all-paths helper are reachable through this CLI instead of being exports nothing imports, which is the shape `lint:unused` refuses and rightly.
//
// --path <name> [--root <dir>] -> one absolute path --list -> every known name, one per line --dir -> POLICY_DIR (an empty line means the root) --is <name> -> "true" or "false"
//
// Guarded so importing the module never runs it. ---------------------------------------------------------------------------

function cliMain(argv: string[]): number {
  const mode = argv[0] ?? '';

  if (mode === '--list') {
    for (const n of POLICY_FILES) process.stdout.write(`${n}\n`);
    return 0;
  }
  if (mode === '--dir') {
    process.stdout.write(`${POLICY_DIR}\n`);
    return 0;
  }
  if (mode === '--is') {
    process.stdout.write(`${isPolicyFileName(argv[1] ?? '')}\n`);
    return 0;
  }
  if (mode === '--path') {
    const name = argv[1] ?? '';
    const rootIdx = argv.indexOf('--root');
    const root = rootIdx >= 0 ? (argv[rootIdx + 1] ?? '') : REPO_ROOT;
    if (root === '') throw new Error('policyPath: --root was given without a directory');
    process.stdout.write(`${policyPath(name, root)}\n`);
    return 0;
  }
  if (mode === '--all-paths') {
    const rootIdx = argv.indexOf('--root');
    const root = rootIdx >= 0 ? (argv[rootIdx + 1] ?? '') : REPO_ROOT;
    if (root === '') throw new Error('policyPath: --root was given without a directory');
    for (const p of allPolicyPaths(root)) process.stdout.write(`${p}\n`);
    return 0;
  }

  throw new Error(
    `policy-paths: unknown mode "${mode}". Expected --path, --all-paths, --list, --dir or --is.`
  );
}

// process.argv[1] is this file's path only when it was EXECUTED. An import leaves it pointing at the importer, so the comparison is false.
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    process.exit(cliMain(process.argv.slice(2)));
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}

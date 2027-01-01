/**
 * trace-judge: the pure half of the path-trace honesty judgement, with no process, filesystem or ledger I/O.
 *
 * WHY A MODULE OF ITS OWN. check:ci-gate-contract's selftest proves trace-honest's `traceFindings` fires on a fixture read outside the declared paths. Importing it from trace-honest.ts dragged trace-honest.ts and path-trace.ts, with every tree write and agent/** read they hold, into that gate's reach (check:ci-gate-tree-writes, check:ci-record-paths). The judgement, the lock entry and attribution shapes it reads, and the build-producer table now live here, and path-trace.ts and trace-honest.ts import them, so a reader of the judgement reaches nothing heavier than input-hash.ts.
 */
import {
  CARRY_EXEMPT_REL,
  GLOBAL_INPUTS,
  lockfileReachedBy,
  matchGlob,
  RUNNER_DATA,
} from './input-hash.js';

export interface LockEntry {
  id: string;
  run: string;
  gate: boolean;
  paths?: string[];
  /** W2.4 (gate-spec.ts): tracked directories whose listing the gate reads, '' the root. */
  lists?: string[];
  /** W2.4 (gate-spec.ts): globs whose matching tracked names the gate reads. */
  names?: string[];
  /** W2.4 (gate-spec.ts): ref names whose commit the gate's verdict depends on; a trace writes them for pinned history reads (F2 B5). */
  refs?: string[];
  pathsOrigin?: string;
  leaves?: string[];
  needs?: string[];
  mutex?: string[];
  slow?: boolean;
  ciOnly?: string;
  [k: string]: unknown;
}

export interface Attribution {
  reads: Set<string>;
  gitlinkReads: Set<string>;
  /** Tracked directories listed, and the nearest tracked directory above a lookup that found nothing (a new file there would be found); '' is the repository root. */
  listed: Set<string>;
  /** Evidence that the verdict depends on git HISTORY no named ref pins (objects, refs, a history subcommand): every such exec and read, deduplicated, with no cap, so a pinned exec beside an unpinned one can never hide it (F2 B5). */
  gitHistory: string[];
  /** Evidence that the gate enumerates the tracked file list through the index (`git ls-files` and kin). */
  gitIndex: string[];
  /** Evidence that the gate reads what tracked files hold through the index (`git ls-files -s` and kin). A content use also counts as an index use, so gitIndex is never empty when this is not; gitIndex keeps at most 3 entries, so a content use after three index uses is shown here alone. Optional so an Attribution built by hand (trace-honest.ts selftest) needs no change. */
  gitContent?: string[];
  /** Network peers the gate connected to (neither loopback nor a unix socket), sorted. Optional for the same reason. */
  network?: string[];
  /** Evidence that the gate reads the tracked NAME set through `git ls-files` with name-only flags: `names: ['**']`, not whole-tree. Optional for the same reason. */
  gitNames?: string[];
  /** The `names` globs those scans fold to: `**` for a scan with no pathspec, the pathspec globs otherwise (F2 B3). Optional for the same reason: a hand-built Attribution with gitNames and no globs reads as `['**']`. */
  gitNameGlobs?: string[];
  /** Content globs read through git (`ls-files -s -- <pathspec>`, `git diff --quiet <tracked file>`, `git diff REV -- <pathspec>`): the lock entry's `paths` must cover them (F2 B3, B4). Optional for the same reason. */
  gitContentGlobs?: string[];
  /** The plain ref names every history exec was pinned to (F2 B5): the lock entry's `refs`. A history exec no ref pins is in gitHistory instead. Optional for the same reason. */
  gitRefs?: string[];
  ignored: Map<string, number>;
  /** Existing untracked files or directories read outside the dependency and toolchain trees: build output, a few examples. */
  buildOutput: string[];
  /** Untracked state under .ci/cache read outside the toolchain: the verdict can move with cache contents. */
  cacheState: string[];
}

/**
 * Untracked build output a manifest node produces, by the prefix it writes under. A read of build output under no row here has no producer node, so no needs edge can cover it and the gate stays whole-tree: the safe direction for a row this table lacks. A row naming the wrong node would be unsound, so each one is the node whose own command writes that directory (package.json build:packages, build:cli, build:www).
 */
export const BUILD_PRODUCERS: ReadonlyArray<{ prefix: string; node: string }> = [
  { prefix: 'packages/shared/dist/', node: 'build:packages' },
  { prefix: 'packages/provisioning/dist/', node: 'build:packages' },
  { prefix: 'packages/cli/dist/', node: 'build:cli' },
  { prefix: 'packages/www/dist/', node: 'build:www' },
  // `astro build` (packages/www build) writes its generated types under .astro beside dist.
  { prefix: 'packages/www/.astro/', node: 'build:www' },
];

/** The manifest node that writes `rel` (a file under its output, or the output directory itself), or undefined when none does. */
export function producerOf(rel: string): string | undefined {
  return BUILD_PRODUCERS.find((x) => rel.startsWith(x.prefix) || `${rel}/` === x.prefix)?.node;
}

/** The suffix uncoveredBuildOutput gives a read no manifest node builds. */
const UNPRODUCED_SUFFIX = ' (no manifest node builds it)';

/** The build-output reads whose producer is not among `closure`, each with that producer or the fact that none exists. */
export function uncoveredBuildOutput(
  buildOutput: readonly string[],
  closure: ReadonlySet<string>
): string[] {
  const out: string[] = [];
  for (const b of buildOutput) {
    const node = producerOf(b);
    if (node === undefined) out.push(`${b}${UNPRODUCED_SUFFIX}`);
    else if (!closure.has(node)) out.push(`${b} (built by ${node})`);
  }
  return out;
}

/** Code-unit order, spelled out so the sort is not a locale question. */
const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface Finding {
  id: string;
  mode: 'trace' | 'sparse';
  what: string;
  fix: string;
}

// ---------------------------------------------------------------------------
// pure judgement
// ---------------------------------------------------------------------------

/** The globs a gate's hash already covers: its paths plus the global inputs. */
export function declaredGlobs(entry: LockEntry): string[] {
  return [...(entry.paths ?? []), ...GLOBAL_INPUTS];
}

/** Whether a tracked path is a declared input: matched by a glob, or a file of the gate's leaf closure. */
export function isDeclared(
  p: string,
  globs: readonly string[],
  leafFiles: ReadonlySet<string>
): boolean {
  // A nested workspace lockfile is declared when the gate's globs or leaves reach its directory: input-hash.ts hashes it under the same rule (K8).
  return (
    leafFiles.has(p) || globs.some((g) => matchGlob(g, p)) || lockfileReachedBy(p, globs, leafFiles)
  );
}

/**
 * Whether one declared glob reaches every NEW direct child of `dir` ('' the root) a listing would see: a new file, and a new subdirectory, whose names hash moves only through a file inside it. `D/**` reaches both; `D/*` reaches the file and misses the subdirectory, so it does not declare the listing.
 */
export function listingDeclared(dir: string, globs: readonly string[]): boolean {
  const base = dir === '' ? '' : `${dir}/`;
  const file = `${base}zz-trace-honest-probe`;
  const nested = `${base}zz-trace-honest-probe/zz-trace-honest-probe`;
  return globs.some((g) => matchGlob(g, file) && matchGlob(g, nested));
}

/**
 * Whether a declared glob reaches every path a traced glob `g` reaches: the same glob, `**`, a `D/**` above it, or, for a `g` with no `**`, a declared glob matching `g` read as a literal path (a `*` in `g` stands for any one segment piece, which only a wildcard in the declared glob can match). A `g` holding `**` is never covered by a one-level `*`, which is what the literal reading alone would get wrong.
 */
export function globDeclared(g: string, globs: readonly string[]): boolean {
  return globs.some(
    (d) =>
      d === g ||
      d === '**' ||
      (d.endsWith('/**') && g.startsWith(d.slice(0, -2))) ||
      (!g.includes('**') && matchGlob(d, g))
  );
}

export function fixFor(entry: LockEntry): string {
  return entry.pathsOrigin === 'traced'
    ? `re-trace it: npx tsx scripts/ci-runner/path-trace.ts --gate ${entry.id} --write`
    : `widen the declared paths of ${entry.id} in scripts/ci-runner/manifest.ts to cover it (then npm run gen:gates-lock), or replace them with a trace: drop its paths and run npx tsx scripts/ci-runner/path-trace.ts --gate ${entry.id} --write`;
}

/** The honesty findings of one traced run. */
export function traceFindings(
  entry: LockEntry,
  attr: Attribution,
  exit: number,
  leafFiles: ReadonlySet<string>,
  /** Every node the gate reaches through needs (path-trace.ts needsClosure); defaults to its direct needs. */
  closure: ReadonlySet<string> = new Set(entry.needs ?? []),
  /** Whether the gate's hash holds the runner's data files (input-hash.ts `runnerDataReaders`). A gate it leaves out must name the ones it reads. */
  hashesRunnerData = false
): Finding[] {
  const out: Finding[] = [];
  const fix = fixFor(entry);
  const add = (what: string, f = fix): void => {
    out.push({ id: entry.id, mode: 'trace', what, fix: f });
  };
  if (exit !== 0) {
    add(
      `exited ${exit} under the trace, so its read set cannot be vouched for`,
      `make it green in this tree first: ${entry.run}`
    );
  }
  // path-trace collects every unpinned history read (F2 B5); the first few name the class, the count says the rest exists.
  const history = attr.gitHistory;
  for (const e of history.slice(0, 5))
    add(
      `reads git history no named ref pins (${e}); a gate whose verdict moves with history cannot declare paths`,
      `drop its paths (it hashes the whole tree then) or add it to ${CARRY_EXEMPT_REL} with the reason`
    );
  if (history.length > 5) add(`and ${history.length - 5} more unpinned history read(s)`);
  // F2 B5: a history read pinned to named refs is honest once `refs` declares each one, since input-hash.ts hashes the sha each resolves to.
  const refs = new Set(entry.refs ?? []);
  for (const r of attr.gitRefs ?? [])
    if (!refs.has(r))
      add(
        `reads git history at ref ${r}, and refs does not declare it, so the ref can move with no input hash moving`,
        `declare refs: [${JSON.stringify(r)}] on ${entry.id} (re-trace it: npx tsx scripts/ci-runner/path-trace.ts --gate ${entry.id} --write)`
      );
  for (const e of attr.gitIndex)
    add(
      `enumerates the tracked file list through the git index (${e}), so a new file anywhere can change its verdict`,
      `drop its paths, so it hashes the whole tree`
    );
  // A name-only ls-files scan is honest once the gate declares the names it folds to: the whole name set, or its pathspec globs (F2 B3). A hand-built attribution with scans and no folded globs reads as the whole set.
  const names = entry.names ?? [];
  const scanned = attr.gitNameGlobs ?? ((attr.gitNames ?? []).length > 0 ? ['**'] : []);
  const missingNames = scanned.filter((g) => !globDeclared(g, names));
  // With folded globs and no recorded command (a hand-built attribution), the finding says so rather than inventing a command line.
  if (missingNames.length > 0)
    for (const e of (attr.gitNames ?? []).length > 0
      ? (attr.gitNames ?? [])
      : ['no scan command recorded'])
      add(
        `reads the tracked name set through the git index (${e}), and names: [${missingNames.map((g) => `'${g}'`).join(', ')}] is not declared`,
        `declare names: [${missingNames.map((g) => `'${g}'`).join(', ')}] on ${entry.id} (re-trace it: npx tsx scripts/ci-runner/path-trace.ts --gate ${entry.id} --write)`
      );
  // F2 B3/B4: what a narrowed `ls-files -s` or a `git diff <file>` reads through git is content, and the declared paths must reach it.
  for (const g of attr.gitContentGlobs ?? [])
    if (!globDeclared(g, declaredGlobs(entry)))
      add(`reads what ${g} holds through git, outside its paths`);
  for (const peer of attr.network ?? [])
    add(
      `connects to ${peer}, so its verdict can move with nothing in the tree moving`,
      `drop its paths, lists and names, or add it to ${CARRY_EXEMPT_REL} with the reason`
    );
  for (const c of attr.cacheState)
    add(
      `reads untracked cache state (${c}), so its verdict can move with no tracked input moving`,
      `drop its paths, or add it to ${CARRY_EXEMPT_REL} with the reason`
    );
  // Each build-output read needs ITS producer among the gate's needs: an unrelated edge covers nothing.
  // Output no manifest node builds has no needs edge to add, and no paths or whole-tree hash covers an untracked file: the fix is the file (local state a clean checkout never has) or a carry exemption (output CI has too).
  for (const b of uncoveredBuildOutput(attr.buildOutput, closure))
    add(
      `reads untracked build output ${b} with no needs edge naming its producer, so no input hash moves when that output does`,
      b.endsWith(UNPRODUCED_SUFFIX)
        ? `nothing builds it, so no needs edge or paths can cover it: delete it if it is local state a clean checkout never has (or judge the gate in a clean lease tree), or, when CI has it too, add ${entry.id} to ${CARRY_EXEMPT_REL} with kind cache`
        : `add the producer to the needs of ${entry.id} in scripts/ci-runner/manifest.ts`
    );
  const globs = declaredGlobs(entry);
  const reads = [...attr.reads].filter((p) => !isDeclared(p, globs, leafFiles)).sort(byteOrder);
  if (!hashesRunnerData)
    for (const p of RUNNER_DATA)
      if (
        attr.reads.has(p) &&
        !leafFiles.has(p) &&
        !(entry.paths ?? []).some((g) => matchGlob(g, p))
      )
        add(
          `reads ${p}, which its hash leaves out: no file it declares names it, so its verdict would be carried over a change to that file`
        );
  const shown = reads.slice(0, 20);
  for (const p of shown) add(`reads ${p}, outside its paths`);
  if (reads.length > shown.length)
    add(`and ${reads.length - shown.length} more undeclared read(s)`);
  // A listing is declared by `lists` naming the directory, or by a paths or names glob reaching a new child of it.
  const lists = new Set(entry.lists ?? []);
  for (const d of [...attr.listed].sort(byteOrder)) {
    if (!lists.has(d) && !listingDeclared(d, [...globs, ...names])) {
      const shown = d === '' ? 'the repository root' : `${d}/`;
      add(
        `lists ${shown} (or looks up a name there that does not exist), so a new file there changes what it sees, and neither lists nor a declared glob covers it`,
        `${fixFor(entry)}; or add ${JSON.stringify(d)} to its lists`
      );
    }
  }
  for (const g of [...attr.gitlinkReads].sort(byteOrder)) {
    if (!globs.some((x) => x === g || x === `${g}/**`))
      add(`reads inside submodule ${g}, and neither ${g} nor ${g}/** is declared`);
  }
  return out;
}

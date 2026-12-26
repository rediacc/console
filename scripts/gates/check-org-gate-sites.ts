/**
 * check:ci-org-gate-sites -- the per-request org selection lives in the org gate only (PLAN-identity-sso D2, box F7).
 *
 * WHY. A session is bound to one org (D1), and `orgGate` (private/account/src/middleware/org-gate.ts) is the one place
 * that refuses a request naming another org (403 ORG_SESSION_MISMATCH). A route that still reads the requested org
 * itself (`readRequestedOrgId`) and resolves it through `orgService.resolveUserOrg` or `selectUserOrg` skips that
 * refusal: any session of a user then acts in every org the user belongs to. The sweep (F4 to F7) moved the routes to
 * the gate; this gate keeps a new route from bringing the bypass back.
 *
 * THE RULE. Every reference to `readRequestedOrgId`, `selectUserOrg` or `resolveUserOrg` under private/account/src
 * is counted per file from the oxc AST: a call (plain, optional or computed `obj['name'](...)`) and a bare reference
 * (`const f = orgService.resolveUserOrg`, an alias that would hide the call) both count; a declaration does not (the
 * function in utils/request.ts, the methods in org.service.ts) and neither does an import or export specifier.
 * .ci/config/org-gate-sites.json is a shrink-only map `{ file: { count, reason } }` of the sites that stay legitimately
 * (the gate itself, sign-in choosing which org to bind, the services that resolve a stored org, test seeds). The
 * gate fails on a file that is not in the map, on a count above its entry, and on a STALE entry (a count below its
 * entry, or a mapped file with no site): a removed site must be drained from the map in the same change, so the
 * allowance never stays wider than the tree.
 *
 * `--write-baseline` rewrites the counts from the tree and refuses any growth (scripts/lib/shrink-only-baseline.ts);
 * a kept entry keeps its reason. `--root <dir>` scans another tree (the gate test's scratch copy).
 *
 * ---- gate ----
 * step: Org selection lives in the org gate only
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { runControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { countAdditions, writeBaselineVerdict } from '../lib/shrink-only-baseline.js';
import { lineAt, parseModule, sourceFiles } from './lib/oxc-module.js';
import { type Node, walk } from './lib/page-reachability.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const SRC = 'private/account/src';
const BASELINE_REL = '.ci/config/org-gate-sites.json';
/** The names whose use outside the gate is the bypass. */
export const SITE_NAMES: ReadonlySet<string> = new Set([
  'readRequestedOrgId',
  'selectUserOrg',
  'resolveUserOrg',
]);
/** Fewer source files than this means the tree moved and the scan judged nothing. */
const MIN_FILES = 200;

export interface Site {
  line: number;
  name: string;
}

export interface MapEntry {
  count: number;
  reason: string;
}

/** Code-unit order, never localeCompare: the verdict order must not depend on the host locale. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The parent kinds where an identifier named like a site is a declaration or a specifier, never a use. */
function isDeclarationPosition(node: Node, parent: Node | null): boolean {
  if (!parent) return false;
  switch (parent.type) {
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'TSDeclareFunction':
      return parent.id === node || (parent.params as Node[] | undefined)?.includes(node) === true;
    case 'MethodDefinition':
    case 'TSAbstractMethodDefinition':
    case 'PropertyDefinition':
    case 'TSPropertySignature':
    case 'TSMethodSignature':
      return parent.key === node && parent.computed !== true;
    case 'Property':
      // An object literal key names a property, and a shorthand's value side is the use; a destructuring key is
      // counted with its pattern property in `sitesIn`.
      return parent.key === node && parent.computed !== true;
    case 'VariableDeclarator':
      // `const selectUserOrg = ...` binds a local; the initializer is a separate child.
      return parent.id === node;
    case 'ArrowFunctionExpression':
      return (parent.params as Node[] | undefined)?.includes(node) === true;
    case 'ImportSpecifier':
    case 'ImportDefaultSpecifier':
    case 'ImportNamespaceSpecifier':
    case 'ExportSpecifier':
      return true;
    default:
      return false;
  }
}

/** Every use of a site name in one module, in source order. Throws when oxc cannot parse it. */
export function sitesIn(file: string, src: string): Site[] {
  const program = parseModule(file, src);
  const out: Site[] = [];
  walk(program, (n, parent) => {
    if (n.type === 'Property' && parent?.type === 'ObjectPattern' && n.computed !== true) {
      // `const { resolveUserOrg } = orgService` reads the property: one site, and its local name is not another.
      const key = n.key as Node;
      if (key.type === 'Identifier' && SITE_NAMES.has(key.name as string)) {
        out.push({ line: lineAt(src, n.start), name: key.name as string });
        return false;
      }
      // `const { foo: selectUserOrg } = x` binds a local named like a site; it reads no site property.
      const value = n.value as Node;
      if (value.type === 'Identifier' && SITE_NAMES.has(value.name as string) && value !== key) {
        return false;
      }
      return undefined;
    }
    if (n.type === 'MemberExpression') {
      const prop = n.property as Node;
      const name =
        n.computed === true
          ? prop.type === 'Literal' && typeof prop.value === 'string'
            ? prop.value
            : null
          : prop.type === 'Identifier'
            ? (prop.name as string)
            : null;
      if (name && SITE_NAMES.has(name)) out.push({ line: lineAt(src, n.start), name });
      return undefined;
    }
    if (n.type === 'Identifier' && SITE_NAMES.has(n.name as string)) {
      // A member's property was counted with its member expression above.
      if (
        parent?.type === 'MemberExpression' &&
        parent.property === n &&
        parent.computed !== true
      ) {
        return undefined;
      }
      if (isDeclarationPosition(n, parent)) return undefined;
      out.push({ line: lineAt(src, n.start), name: n.name as string });
    }
    return undefined;
  });
  return out.sort((a, b) => a.line - b.line);
}

/** Per-file counts over `files` (repo-relative), read through `read`. */
export function countSites(
  files: readonly string[],
  read: (rel: string) => string
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const rel of files) {
    const n = sitesIn(rel, read(rel)).length;
    if (n > 0) counts[rel] = n;
  }
  return counts;
}

/** The verdict lines for a tree's counts against the map; empty means the tree agrees with it. */
export function judge(counts: Record<string, number>, map: Record<string, MapEntry>): string[] {
  const findings: string[] = [];
  for (const [file, n] of Object.entries(counts)) {
    const entry = map[file];
    if (!entry) {
      findings.push(
        `${file}: ${n} new org-selection site(s); move them to orgGate/requireOrg (middleware/org-gate.ts)`
      );
    } else if (n > entry.count) {
      findings.push(
        `${file}: ${entry.count} -> ${n} site(s); the allowance only shrinks, move the new site(s) to orgGate`
      );
    } else if (n < entry.count) {
      findings.push(
        `${file}: ${entry.count} -> ${n} site(s); STALE, shrink the entry in ${BASELINE_REL} (--write-baseline)`
      );
    }
  }
  for (const file of Object.keys(map)) {
    if (!(file in counts)) {
      findings.push(
        `${file}: no site left; STALE, drop the entry from ${BASELINE_REL} (--write-baseline)`
      );
    }
  }
  return findings.sort(byCodeUnit);
}

function readMap(file: string): Record<string, MapEntry> | null {
  if (!fs.existsSync(file)) return null;
  const body = JSON.parse(fs.readFileSync(file, 'utf-8')) as { sites?: Record<string, MapEntry> };
  if (!body.sites || typeof body.sites !== 'object') {
    throw new Error(`${file} carries no "sites" object, so it allows nothing and judges nothing`);
  }
  return body.sites;
}

function countsOf(map: Record<string, MapEntry>): Record<string, number> {
  return Object.fromEntries(Object.entries(map).map(([f, e]) => [f, e.count]));
}

function treeFiles(root: string): string[] {
  return sourceFiles(path.join(root, SRC), root).sort(byCodeUnit);
}

function selftest(): number {
  const plain = 'const org = await orgService.resolveUserOrg(userId, readRequestedOrgId(c));\n';
  const map: Record<string, MapEntry> = { 'r.ts': { count: 2, reason: 'control' } };
  const real = treeFiles(REPO);
  const realRead = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf-8');
  const realMap = readMap(path.join(REPO, BASELINE_REL));
  const realCounts = realMap ? countSites(real, realRead) : {};
  const planted = 'private/account/src/routes/forensics.ts';
  const plantedCounts = realMap
    ? countSites(real, (rel) =>
        rel === planted
          ? `${realRead(rel)}\nexport const bypass = (s: any, c: any) => s.selectUserOrg('u', c);\n`
          : realRead(rel)
      )
    : {};
  const firstMapped = realMap ? Object.keys(realMap)[0] : undefined;
  const drained: Record<string, number> = { ...realCounts };
  if (firstMapped) drained[firstMapped] = (drained[firstMapped] ?? 1) - 1;
  if (firstMapped && drained[firstMapped] === 0) delete drained[firstMapped];

  return runControls([
    {
      name: 'CONTROL: a route call and its readRequestedOrgId argument are two sites',
      ok: sitesIn('r.ts', plain).length === 2,
    },
    {
      name: 'CONTROL: the tree agreeing with its map is clean',
      ok: judge({ 'r.ts': 2 }, map).length === 0,
    },
    {
      name: 'PLANT: a new site in a mapped file fires (the allowance grew)',
      ok: judge({ 'r.ts': 3 }, map).some((f) => f.includes('only shrinks')),
    },
    {
      name: 'PLANT: a site in a file the map does not name fires',
      ok: judge({ 'r.ts': 2, 'new.ts': 1 }, map).some((f) => f.startsWith('new.ts:')),
    },
    {
      name: 'PLANT: a removed site demands a shrink (stale count)',
      ok: judge({ 'r.ts': 1 }, map).some((f) => f.includes('STALE')),
    },
    {
      name: 'PLANT: a file whose last site went demands its entry be dropped',
      ok: judge({}, map).some((f) => f.includes('drop the entry')),
    },
    {
      name: 'PLANT: an optional call is a site',
      ok: sitesIn('r.ts', 'orgService?.selectUserOrg?.(u, o);').length === 1,
    },
    {
      name: "PLANT: a computed call orgService['resolveUserOrg'](...) is a site",
      ok: sitesIn('r.ts', "orgService['resolveUserOrg'](u);").length === 1,
    },
    {
      name: 'PLANT: an alias of the method is a site, so a call through it cannot hide',
      ok:
        sitesIn('r.ts', 'const f = orgService.resolveUserOrg; f(u);').length === 1 &&
        sitesIn('r.ts', 'const { resolveUserOrg } = orgService;').length === 1 &&
        sitesIn('r.ts', 'const { selectUserOrg: pick } = orgService; pick(u);').length === 1,
    },
    {
      name: 'CONTROL: declarations, specifiers and object keys are not sites',
      ok:
        sitesIn(
          'r.ts',
          [
            "import { readRequestedOrgId } from './request.js';",
            'export function readRequestedOrgId(c: unknown) { return c; }',
            'class S { async selectUserOrg() {} resolveUserOrg = 1; }',
            'const o = { resolveUserOrg: 1 };',
            'export { readRequestedOrgId as r };',
            'const selectUserOrg = 1;',
            'const { foo: resolveUserOrg } = x;',
            'function f(readRequestedOrgId: string) { return 1; }',
            'const g = (selectUserOrg: string) => 1;',
          ].join('\n')
        ).length === 0,
    },
    {
      name: 'PLANT: a bare identifier used as a computed member key is a site',
      ok: sitesIn('r.ts', 'handlers[selectUserOrg];').length === 1,
    },
    {
      name: 'SCRATCH: the real tree agrees with the committed map',
      ok: realMap !== null && judge(realCounts, realMap).length === 0,
      detail: realMap ? judge(realCounts, realMap).join('\n') : `${BASELINE_REL} is missing`,
    },
    {
      name: 'SCRATCH: a site planted into a copy of a real route fires against the real map',
      ok:
        realMap !== null && judge(plantedCounts, realMap).some((f) => f.startsWith(`${planted}:`)),
    },
    {
      name: 'SCRATCH: a site removed from a copy of the real tree demands a shrink',
      ok: realMap !== null && judge(drained, realMap).some((f) => f.includes('STALE')),
    },
    {
      name: 'baseline: a reseed that drains is allowed, one that grows is refused',
      ok:
        writeBaselineVerdict({
          baselineExists: true,
          firstSeedFlag: false,
          additions: countAdditions({ 'a.ts': 2 }, { 'a.ts': 1 }),
        }) === null &&
        writeBaselineVerdict({
          baselineExists: true,
          firstSeedFlag: false,
          additions: countAdditions({ 'a.ts': 2 }, { 'a.ts': 2, 'b.ts': 1 }),
        })?.kind === 'would-grow',
    },
  ]);
}

function writeBaseline(root: string, counts: Record<string, number>, firstSeed: boolean): number {
  const file = path.join(root, BASELINE_REL);
  const previous = readMap(file);
  const verdict = writeBaselineVerdict({
    baselineExists: previous !== null,
    firstSeedFlag: firstSeed,
    additions: previous ? countAdditions(countsOf(previous), counts) : [],
  });
  if (verdict !== null) {
    console.error(
      `✗ refused to write ${BASELINE_REL}: ${
        verdict.kind === 'would-grow' ? verdict.added.join('; ') : verdict.kind
      }`
    );
    return 1;
  }
  const sites: Record<string, MapEntry> = {};
  for (const f of Object.keys(counts).sort(byCodeUnit)) {
    sites[f] = {
      count: counts[f] as number,
      reason: previous?.[f]?.reason ?? 'SEED: no reason yet',
    };
  }
  const body: Record<string, unknown> = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>)
    : {
        note: 'PLAN-identity-sso D2: the org-selection sites allowed outside the org gate; shrink-only.',
      };
  fs.writeFileSync(file, `${JSON.stringify({ ...body, sites }, null, 2)}\n`);
  console.log(`baseline written: ${Object.keys(sites).length} file(s)`);
  return 0;
}

function main(): number {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    const failed = selftest();
    if (failed === 0) console.log('check-org-gate-sites: selftest ok');
    return failed === 0 ? 0 : 1;
  }
  const rootAt = args.indexOf('--root');
  const root = rootAt >= 0 ? path.resolve(args[rootAt + 1] ?? '.') : REPO;
  const files = treeFiles(root);
  if (files.length < MIN_FILES) {
    console.error(
      `✗ VACUOUS: ${files.length} source file(s) under ${SRC}, below the floor of ${MIN_FILES}; the tree moved or the submodule is absent`
    );
    return 1;
  }
  const counts = countSites(files, (rel) => fs.readFileSync(path.join(root, rel), 'utf-8'));
  if (args.includes('--write-baseline')) {
    return writeBaseline(root, counts, args.includes('--first-seed'));
  }
  const map = readMap(path.join(root, BASELINE_REL));
  if (!map) {
    console.error(`✗ ${BASELINE_REL} is missing, so nothing is allowed and nothing was judged`);
    return 1;
  }
  const findings = judge(counts, map);
  for (const f of findings) console.error(`✗ ${f}`);
  if (findings.length > 0) {
    console.error(
      `\n  ${findings.length} finding(s). A route resolves its org through orgGate or requireOrg (PLAN-identity-sso D2).`
    );
    return 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(
    `✓ org selection: ${files.length} file(s) scanned, ${total} mapped site(s) in ${Object.keys(counts).length} file(s), none new`
  );
  return 0;
}

if (isEntryPoint(import.meta.filename)) process.exit(main());

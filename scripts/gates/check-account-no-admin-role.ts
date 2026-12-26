/**
 * check:ci-account-no-admin-role -- the account service has no `admin` USER
 * role: the privileged role is `root`.
 *
 * WHY THIS REPLACED A GREP. The old gate was an inline
 * `! grep -rn "enum.*customer.*admin" <files> 2>/dev/null`. Negated, with stderr
 * discarded, so a moved or renamed file (grep error, exit 2) read as a pass,
 * and a role enum wrapped over several lines (prettier does that once an enum
 * grows) never matched a single-line pattern. Both are green-without-running.
 *
 * THE RULE. In each target file, every enum array (`enum: [...]` for drizzle,
 * `z.enum([...])` for zod), wrapped or not, literal or passed by name through a
 * same-file `const NAME = [...]`, that holds `customer` or `root` (the user-role
 * vocabulary) must not also hold `admin`. Each file must contain at least one
 * such user-role enum, and every enum reference must resolve to a list of
 * string literals, or the gate refuses: a file whose role enum was renamed
 * away, or whose list is built from identifiers, would otherwise pass with
 * nothing checked.
 *
 * A list IMPORTED from `@rediacc/shared/<sub>` resolves too: the `export const NAME = [...]` of that
 * module (`packages/shared/src/<sub>.ts`, or the directory `<sub>/`) is read, so a shared list holding `admin` beside
 * `customer` or `root` is policed like a same-file one. A name that resolves nowhere is still refused.
 *
 * ---- gate ----
 * step: Check no admin user role (must be root)
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dispatchSelftest, selftestFailer } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const TARGETS = ['private/account/src/db/schema.ts', 'private/account/src/types/user.ts'];
/**
 * The fewest user-role enums the two targets may hold between them: one `role` column in the schema and one zod enum in the user types (2 measured 2026-12-03). Fewer means the scan lost an enum and a green would mean the rule judged less than it claims.
 */
export const MIN_USER_ENUMS = 2;

/** The refusal text when the scan judged fewer enums than the floor, or null when the count is enough. */
export function vacuity(checked: number): string | null {
  return checked < MIN_USER_ENUMS
    ? `VACUOUS: ${checked} user-role enum(s) judged, below the floor of ${MIN_USER_ENUMS}; the gate is not seeing the role enums, so its green would mean nothing.`
    : null;
}

export interface EnumHit {
  line: number;
  values: string[];
}

const quotedValues = (body: string): string[] =>
  [...body.matchAll(/['"`]([^'"`]*)['"`]/g)].map((v) => v[1] as string);

/**
 * Every `const NAME = [..]` array in `src` (an `as const` suffix or a type annotation allowed), by name. With
 * `exportedOnly`, only `export const NAME = [..]` counts: a list another module imports is an exported one, so a
 * same-named list the shared module keeps private is never read in its place (review d025e58a.1).
 */
function constArrays(
  src: string,
  known: ReadonlyMap<string, string[]> = new Map(),
  exportedOnly = false
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const lookup = (name: string): string[] | undefined => out.get(name) ?? known.get(name);
  const re = /(\bexport\s+)?\b(const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*\[([^\]]*)\]/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (exportedOnly && !(m[1] && m[2] === 'const')) continue;
    const body = m[4] ?? '';
    const elements = body
      .split(',')
      .map((e) => e.trim())
      .filter((e) => e !== '');
    // Only a list of string literals is readable, plus a spread of a list already read (`[...OTHER, 'x']`); one
    // built from other identifiers (`[CUSTOMER, ADMIN]`) stays unresolved, so the enum that uses it is refused
    // rather than read as empty (review ed8786f4.3).
    const values: string[] = [];
    const readable = elements.every((e) => {
      if (/^(['"`])[^'"`]*\1$/.test(e)) {
        values.push(...quotedValues(e));
        return true;
      }
      const spread = /^\.\.\.([A-Za-z_$][\w$]*)$/.exec(e);
      const inner = spread ? lookup(spread[1] as string) : undefined;
      if (inner) values.push(...inner);
      return inner !== undefined;
    });
    if (readable) out.set(m[3] as string, values);
  }
  return out;
}

/**
 * Every enum in `src`, wrapped or not: an `enum: [..]` / `enum([..])` literal, or an
 * `enum(NAME)` / `enum: NAME` reference resolved through a same-file `const NAME = [..]`
 * (review 5fe6ca54.3). A reference that does not resolve is returned in `unresolved`.
 */
export function enumArrays(
  src: string,
  imported: ReadonlyMap<string, string[]> = new Map()
): EnumHit[] & { unresolved?: EnumHit[] } {
  const out: EnumHit[] & { unresolved?: EnumHit[] } = [];
  const unresolved: EnumHit[] = [];
  const consts = new Map([...imported, ...constArrays(src, imported)]);
  const lineOf = (index: number): number => src.slice(0, index).split('\n').length;
  const literal = /\benum\s*(?::|\()\s*\[([^\]]*)\]/g;
  for (let m = literal.exec(src); m; m = literal.exec(src)) {
    out.push({ line: lineOf(m.index), values: quotedValues(m[1] ?? '') });
  }
  const reference = /\benum\s*(?::|\()\s*([A-Za-z_$][\w$]*)\b/g;
  for (let m = reference.exec(src); m; m = reference.exec(src)) {
    const values = consts.get(m[1] as string);
    if (values) out.push({ line: lineOf(m.index), values });
    else unresolved.push({ line: lineOf(m.index), values: [m[1] as string] });
  }
  out.unresolved = unresolved;
  return out;
}

/**
 * The string-literal lists a file imports from `@rediacc/shared/<sub>`: every `const NAME = [...]` of
 * `packages/shared/src/<sub>.ts`, or of the .ts files (tests aside) in the directory `<sub>/`, kept for the names the file
 * imports.
 */
export function importedLists(
  src: string,
  sharedRoot: string,
  ownDir?: string
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (ownDir) {
    const own = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(\.{1,2}\/[\w./-]+)\.js'/g;
    for (const [, names = '', target = ''] of src.matchAll(own)) {
      const file = path.join(ownDir, `${target}.ts`);
      if (!fs.existsSync(file)) continue;
      const lists = constArrays(fs.readFileSync(file, 'utf-8'), new Map(), true);
      for (const name of names.split(',').map((n) => n.replace(/^\s*type\s+/, '').trim())) {
        const values = lists.get(name);
        if (values) out.set(name, values);
      }
    }
  }
  const importRe = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'@rediacc\/shared\/([\w/-]+)'/g;
  for (let m = importRe.exec(src); m; m = importRe.exec(src)) {
    const target = path.join(sharedRoot, m[2] as string);
    const isDir = fs.existsSync(target) && fs.statSync(target).isDirectory();
    const files = isDir
      ? fs.readdirSync(target).map((file) => path.join(target, file))
      : [`${target}.ts`].filter((file) => fs.existsSync(file));
    const names = (m[1] ?? '')
      .split(',')
      .map((n) => n.replace(/^\s*type\s+/, '').trim())
      .filter((n) => n !== '');
    for (const file of files) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.endsWith('.d.ts')) continue;
      const lists = constArrays(fs.readFileSync(file, 'utf-8'), new Map(), true);
      for (const name of names) {
        const values = lists.get(name);
        if (values) out.set(name, values);
      }
    }
  }
  return out;
}

export interface Verdict {
  userEnums: number;
  bad: EnumHit[];
  unresolved: EnumHit[];
}

/**
 * A user-role enum is one holding 'customer' or 'root', the user-role vocabulary, so a list
 * that dropped 'customer' but kept 'root' beside 'admin' is still policed (review 5fe6ca54.4);
 * the org ('owner','admin','member') and partner roles hold neither.
 */
export function judge(src: string, imported?: ReadonlyMap<string, string[]>): Verdict {
  const all = enumArrays(src, imported);
  const user = all.filter((e) => e.values.includes('customer') || e.values.includes('root'));
  return {
    userEnums: user.length,
    bad: user.filter((e) => e.values.includes('admin')),
    unresolved: all.unresolved ?? [],
  };
}

function selftest(): void {
  const fail = selftestFailer((m) => `  FAIL  ${m}`);
  const clean = "role: text('role', { enum: ['customer', 'root'] })\nz.enum(['customer', 'root'])";
  const c = judge(clean);
  if (c.userEnums !== 2 || c.bad.length !== 0)
    fail(`CONTROL: clean enums misjudged ${JSON.stringify(c)}`);
  console.log('  PASS  CONTROL: customer/root enums are accepted and counted');

  const other = "role: text('role', { enum: ['owner', 'admin', 'member'] })";
  const o = judge(other);
  if (o.userEnums !== 0 || o.bad.length !== 0)
    fail('CONTROL: an org-role enum with admin was policed');
  console.log('  PASS  CONTROL: admin in a non-user enum is out of scope');

  const single = "role: text('role', { enum: ['customer', 'admin'] })";
  if (judge(single).bad.length !== 1) fail('single-line plant not caught');
  console.log('  PASS  single-line plant is caught');

  const reorder = "z.enum(['admin', 'customer'])";
  if (judge(reorder).bad.length !== 1) fail('reordered plant not caught');
  console.log('  PASS  reordered plant is caught');

  const wrapped =
    "role: text('role', {\n  enum: [\n    'customer',\n    'root',\n    'admin',\n  ],\n})";
  const w = judge(wrapped);
  if (w.bad.length !== 1 || w.bad[0]?.line !== 2)
    fail(`wrapped plant not caught ${JSON.stringify(w)}`);
  console.log('  PASS  wrapped multi-line plant is caught');

  if (judge('const x = 1;').userEnums !== 0) fail('no-enum source counted an enum');
  console.log('  PASS  a file with no user-role enum reports zero (main() refuses it)');

  const byRef =
    "const USER_ROLES = ['customer', 'admin'] as const;\nconst UserRole = z.enum(USER_ROLES);";
  if (judge(byRef).bad.length !== 1) fail('a role list passed by reference was not caught');
  console.log('  PASS  an enum passed by reference is resolved and caught');

  const noCustomer =
    "role: text('role', { enum: ['root', 'admin'] })\nz.enum(['customer', 'root'])";
  if (judge(noCustomer).bad.length !== 1) fail("a user-role enum without 'customer' escaped");
  console.log("  PASS  a user-role enum that lost 'customer' but kept 'root' is still policed");

  if (judge('z.enum(IMPORTED_ROLES)').unresolved.length !== 1)
    fail('an unresolvable enum reference was not reported');
  console.log('  PASS  an unresolvable enum reference is reported (main() refuses it)');

  const sharedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-admin-role-'));
  fs.mkdirSync(path.join(sharedDir, 'roles'));
  fs.writeFileSync(
    path.join(sharedDir, 'roles', 'index.ts'),
    "export const SHARED_ROLES = ['customer', 'admin'] as const;\nexport const SHARED_OK = ['customer', 'root'] as const;\n"
  );
  const imp = "import { SHARED_ROLES, SHARED_OK } from '@rediacc/shared/roles';\n";
  const lists = importedLists(imp, sharedDir);
  const viaImport = judge(`${imp}z.enum(SHARED_ROLES);\nz.enum(SHARED_OK);`, lists);
  if (viaImport.bad.length !== 1 || viaImport.unresolved.length !== 0)
    fail(`an imported shared list was not resolved and policed ${JSON.stringify(viaImport)}`);
  console.log('  PASS  an imported shared list is resolved, and the one holding admin is caught');
  if (judge(`${imp}z.enum(OTHER_ROLES);`, lists).unresolved.length !== 1)
    fail('an imported name that resolves nowhere was read as resolved');
  console.log('  PASS  an imported name the shared module does not define stays unresolved');
  const oneFile = "import { SHARED_ROLES } from '@rediacc/shared/roles/index';\n";
  if (judge(`${oneFile}z.enum(SHARED_ROLES);`, importedLists(oneFile, sharedDir)).bad.length !== 1)
    fail('a list imported from one file of the shared code was not resolved and policed');
  console.log('  PASS  a list imported from one shared file is resolved, and its admin is caught');
  // A shared list the module keeps private is not what an import names (review d025e58a.1): its twin below holds admin, and must stay unread.
  fs.writeFileSync(
    path.join(sharedDir, 'roles', 'private.ts'),
    "const PRIVATE_ROLES = ['customer', 'admin'] as const;\nexport const PUBLIC_ROLES = ['customer', 'root'] as const;\n"
  );
  const impPrivate = "import { PRIVATE_ROLES, PUBLIC_ROLES } from '@rediacc/shared/roles';\n";
  const privateLists = importedLists(impPrivate, sharedDir);
  if (privateLists.has('PRIVATE_ROLES') || !privateLists.has('PUBLIC_ROLES'))
    fail(
      `a non-exported shared list was read as an imported one ${JSON.stringify([...privateLists])}`
    );
  console.log(
    '  PASS  only an exported shared list resolves an import; a private one stays unread'
  );
  fs.rmSync(sharedDir, { recursive: true, force: true });

  if (vacuity(MIN_USER_ENUMS - 1) === null || !vacuity(0)?.includes('VACUOUS'))
    fail('a count below the floor was not refused as VACUOUS');
  if (vacuity(MIN_USER_ENUMS) !== null) fail('CONTROL: a count at the floor was refused');
  console.log('  PASS  fewer enums than the floor is refused as VACUOUS; the floor itself passes');

  const spread = "const BASE = ['customer'];\nconst R = [...BASE, 'admin'];\nz.enum(R);";
  if (judge(spread).bad.length !== 1) fail('a spread of a same-file list was not read');
  console.log(
    '  PASS  a spread of a list already read is resolved, and the admin beside it is caught'
  );

  const idents = 'const R = [CUSTOMER, ADMIN];\nconst UserRole = z.enum(R);';
  if (judge(idents).unresolved.length !== 1)
    fail('a list built from identifiers was read as resolved');
  console.log('  PASS  a list built from identifiers is reported unresolved, not read as empty');
}

function main(): void {
  if (dispatchSelftest('check-account-no-admin-role', selftest, ' (16 controls)')) return;
  let checked = 0;
  let failed = false;
  for (const rel of TARGETS) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) {
      console.error(
        `✗ ${rel} does not exist, so the admin-role rule checked NOTHING there. Update TARGETS if it moved.`
      );
      failed = true;
      continue;
    }
    const text = fs.readFileSync(p, 'utf-8');
    const v = judge(
      text,
      importedLists(text, path.join(ROOT, 'packages', 'shared', 'src'), path.dirname(p))
    );
    if (v.userEnums === 0) {
      console.error(
        `✗ ${rel} holds no enum containing 'customer' or 'root'; the user-role enum moved or was renamed, so this gate sees nothing. Update TARGETS.`
      );
      failed = true;
      continue;
    }
    for (const u of v.unresolved) {
      console.error(
        `✗ ${rel}:${u.line} enum(${u.values[0]}) references a list this gate cannot resolve in the file, so it checked nothing there. Declare it as a same-file const array or extend the gate.`
      );
      failed = true;
    }
    checked += v.userEnums;
    for (const b of v.bad) {
      console.error(
        `✗ ${rel}:${b.line} user-role enum [${b.values.join(', ')}] contains 'admin'. The privileged user role is 'root'; remove 'admin' (org and partner roles are separate enums).`
      );
      failed = true;
    }
  }
  const empty = vacuity(checked);
  if (empty) {
    console.error(`✗ ${empty}`);
    process.exit(1);
  }
  if (failed) process.exit(1);
  console.log(
    `✓ no admin user role: ${checked} user-role enum(s) across ${TARGETS.length} file(s), none contain 'admin'`
  );
}

if (isEntryPoint(import.meta.filename)) main();

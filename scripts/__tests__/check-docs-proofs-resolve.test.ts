/**
 * Controls for the docs-proof resolver and hasher (scripts/docs-proof/, PLAN-ui-findings-docs-proof.md B1, design D2).
 *
 *   npx tsx scripts/__tests__/check-docs-proofs-resolve.test.ts
 *
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design, and the other
 * scripts/ tests (scripts/ci-runner/__tests__/verify-changed.test.ts) are tsx harnesses the same way. The proof gate
 * (B2) folds this file into its `--selftest`.
 *
 * Every case builds its own fixture tree in a temp directory and resolves refs through the real resolver against real
 * files: a TypeScript symbol, a member `A.b`, a region and a line range, then the Go and Python resolvers, each hashed
 * before and after a whitespace-only edit and a comment-only edit (the hash must hold) and a body change (it must
 * move). Each "must hold" case has a "must move" twin, so a hasher that answers one constant passes neither half.
 * The source fixtures sit in scripts/docs-proof/__fixtures__/ as `.txt` so no formatter rewrites the layout the cases
 * edit, and every edit is asserted to have landed, so a replace that matched nothing cannot pass as "stable".
 * A missing file, symbol or region is a `missing` resolution, and a section comment naming an undeclared proof id is
 * an `undeclared` finding. Zero cases run is a failure.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { checkProofDoc } from '../docs-proof/check.ts';
import { parseProofDoc } from '../docs-proof/doc.ts';
import { HASH_LENGTH, hash12 } from '../docs-proof/normalize.ts';
import { AGENT_DIR, parseRef } from '../docs-proof/ref.ts';
import { type Resolution, readerAt, resolveProof } from '../docs-proof/resolve.ts';
import { loadParser } from '../gates/check-docs-frontmatter.ts';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : `\n     ${detail}`}`);
}

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'docs-proof',
  '__fixtures__'
);
const fixture = (name: string): string => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-proof-resolve-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

/** `src` with every `[from, to]` replaced once; throws when a `from` is absent, so a stale edit cannot fake stability. */
function edit(src: string, ...pairs: [string, string][]): string {
  let out = src;
  for (const [from, to] of pairs) {
    if (!out.includes(from))
      throw new Error(`fixture edit did not land: ${JSON.stringify(from)} is not in the source`);
    out = out.replace(from, to);
  }
  return out;
}

/** Resolve `ref` against a one-file tree holding `src` at `file`. */
function resolveIn(file: string, src: string, ref: string): Resolution {
  const root = fs.mkdtempSync(path.join(tmp, 'tree-'));
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), src);
  return resolveProof(ref, readerAt(root));
}

function hashOf(file: string, src: string, ref: string): string {
  const r = resolveIn(file, src, ref);
  if (r.status !== 'ok') return `unresolved(${r.reason}: ${r.detail})`;
  return r.hash;
}

interface Variants {
  base: string;
  whitespace: string;
  comment: string;
  body: string;
}

/**
 * The three-way contract for one ref: `base`, a whitespace-only edit and a comment-only edit hash the same, and a
 * body change does not. Every variant must resolve, so an unresolved twin cannot pass as "different".
 */
function stability(label: string, file: string, ref: string, v: Variants): void {
  const base = hashOf(file, v.base, ref);
  check(
    `${label}: resolves to a ${HASH_LENGTH}-hex hash`,
    new RegExp(`^[0-9a-f]{${HASH_LENGTH}}$`).test(base),
    base
  );
  check(
    `${label}: the edited variants differ from the base text`,
    v.whitespace !== v.base && v.comment !== v.base
  );
  check(`${label}: stable across a whitespace-only edit`, hashOf(file, v.whitespace, ref) === base);
  check(`${label}: stable across a comment-only edit`, hashOf(file, v.comment, ref) === base);
  const moved = hashOf(file, v.body, ref);
  check(
    `${label}: a body change moves the hash`,
    /^[0-9a-f]+$/.test(moved) && moved !== base,
    `base ${base}, changed ${moved}`
  );
}

// ---- TypeScript ---------------------------------------------------------------------------------------------------

const TS = fixture('sample.ts.txt');
const TS_WS = edit(
  TS,
  [
    'export function greet(name: string): string {',
    'export function greet( name : string ) : string\n{',
  ],
  ['    this.count += by; // add', '\t\tthis.count   +=   by; // add'],
  ["  'failed', // terminal", "      'failed' ,   // terminal"]
).replaceAll('\n', '\r\n');
const TS_COMMENT = edit(
  TS,
  ['// say hi', '/* greet the caller\n     by name */'],
  ['// add', '// add the step to the counter'],
  ['// terminal', '// both are terminal states']
);
const TS_BODY = edit(
  TS,
  ["' there'", "' there!'"],
  ['this.count += by;', 'this.count -= by;'],
  ["  'failed',", "  'failed',\n  'cancelled',"]
);
const tsVariants: Variants = { base: TS, whitespace: TS_WS, comment: TS_COMMENT, body: TS_BODY };
stability('ts symbol greet', 'src/a.ts', 'src/a.ts#greet', tsVariants);
stability('ts member Store.bump', 'src/a.ts', 'src/a.ts#Store.bump', tsVariants);
stability('ts region run-status', 'src/a.ts', 'src/a.ts#region:run-status', tsVariants);
// Lines 3-6 are greet's declaration. TS_WS splits its signature over two lines and TS_COMMENT grows a comment, either
// of which shifts the range, so the range case uses edits that keep every line where it was.
stability('ts range 3-6', 'src/a.ts', 'src/a.ts:3-6', {
  base: TS,
  whitespace: edit(TS, ['  return `hi ${name}`', '      return `hi ${ name }`']),
  comment: edit(TS, ['// say hi', '/* greet the caller by name */']),
  body: TS_BODY,
});

{
  // A string's inner whitespace is content, not layout: it must move the hash.
  const spaced = edit(TS, ["' there'", "'  there'"]);
  check(
    'ts: whitespace inside a string literal moves the hash',
    hashOf('src/a.ts', spaced, 'src/a.ts#greet') !== hashOf('src/a.ts', TS, 'src/a.ts#greet')
  );
  const tpl = edit(TS, ['`hi ${name}`', '`hi  ${name}`']);
  check(
    'ts: whitespace inside a template literal moves the hash',
    hashOf('src/a.ts', tpl, 'src/a.ts#greet') !== hashOf('src/a.ts', TS, 'src/a.ts#greet')
  );
  // A template literal TYPE's text is a string too: a space inside it moves the hash, a space inside its `${ }` does not.
  const ttype = (body: string): string =>
    hashOf('src/t.ts', `export type Key = ${body};\n`, 'src/t.ts#Key');
  check(
    'ts: whitespace inside a template literal type moves the hash',
    ttype('`a - ${string}`') !== ttype('`a  - ${string}`') &&
      ttype('`a - ${string}`') !== ttype('`a-${string}`'),
    `${ttype('`a - ${string}`')} vs ${ttype('`a  - ${string}`')} vs ${ttype('`a-${string}`')}`
  );
  check(
    'ts: ...while whitespace inside its ${ } holes holds',
    ttype('`a - ${string}`') === ttype('`a - ${ string }`')
  );
  // A member hash covers that member only; the class hash covers every member.
  const otherChanged = edit(TS, ['    x();', '    x(1);']);
  check(
    'ts: a sibling member edit leaves Store.bump alone',
    hashOf('src/a.ts', otherChanged, 'src/a.ts#Store.bump') ===
      hashOf('src/a.ts', TS, 'src/a.ts#Store.bump')
  );
  check(
    'ts: ...and moves the class hash Store',
    hashOf('src/a.ts', otherChanged, 'src/a.ts#Store') !== hashOf('src/a.ts', TS, 'src/a.ts#Store')
  );
  check(
    'ts: a nested object member TABLE.beta.gamma resolves',
    resolveIn('src/a.ts', TS, 'src/a.ts#TABLE.beta.gamma').status === 'ok'
  );
  check(
    'ts: a non-exported top-level declaration STATUSES resolves',
    resolveIn('src/a.ts', TS, 'src/a.ts#STATUSES').status === 'ok'
  );
  check(
    'ts: a type alias Status resolves',
    resolveIn('src/a.ts', TS, 'src/a.ts#Status').status === 'ok'
  );
  const r = resolveIn('src/a.ts', TS, 'src/a.ts:3-6');
  check('ts: a line range is flagged fragile', r.status === 'ok' && r.fragile === true);
  const s = resolveIn('src/a.ts', TS, 'src/a.ts#greet');
  check('ts: a symbol is not fragile', s.status === 'ok' && !s.fragile);
  check(
    'ts: a symbol resolution names its lines (3-6)',
    s.status === 'ok' &&
      s.spans.length === 1 &&
      s.spans[0]?.startLine === 3 &&
      s.spans[0].endLine === 6,
    JSON.stringify(s.status === 'ok' ? s.spans : s)
  );
  check(
    'tsx: a component in a .tsx file resolves',
    resolveIn(
      'src/c.tsx',
      'export function RunBlock() {\n  return <a href="/x">Open</a>;\n}\n',
      'src/c.tsx#RunBlock'
    ).status === 'ok'
  );
  check(
    'ts: an overloaded function hashes every signature (a new overload moves it)',
    hashOf(
      'src/o.ts',
      'export function f(a: string): string;\nexport function f(a: any) { return a; }\n',
      'src/o.ts#f'
    ) !==
      hashOf(
        'src/o.ts',
        'export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: any) { return a; }\n',
        'src/o.ts#f'
      )
  );
}

// ---- JSON ---------------------------------------------------------------------------------------------------------

{
  const text = (law: string, before = '') =>
    `{\n  "pages": {${before}\n    "law": {\n      "title": "${law}"\n    }\n  }\n}\n`;
  const at = (src: string) => hashOf('en.json', src, 'en.json#pages.law');
  const base = at(text('Estonian law'));
  check('json: a key path resolves to its value', !base.startsWith('unresolved'), base);
  check(
    'json: lines added before the key leave the hash alone',
    at(text('Estonian law', '\n    "blog": "x",\n    "home": "y",')) === base
  );
  check(
    'json: another layout leaves the hash alone',
    at(JSON.stringify(JSON.parse(text('Estonian law')))) === base
  );
  check('json: another text moves the hash', at(text('German law')) !== base);
  const r = resolveIn('en.json', text('Estonian law'), 'en.json#pages.law');
  check(
    'json: a key path is not fragile and names its lines (3-5)',
    r.status === 'ok' && !r.fragile && r.spans[0]?.startLine === 3 && r.spans[0].endLine === 5,
    JSON.stringify(r.status === 'ok' ? r.spans : r)
  );
}

// ---- Go -----------------------------------------------------------------------------------------------------------

const GO = fixture('sample.go.txt');
const goVariants: Variants = {
  base: GO,
  whitespace: edit(
    GO,
    ['func Greet(name string) string {', 'func Greet( name   string )   string {'],
    ['\ts.Count += by', '        s.Count+=by']
  ),
  comment: edit(
    GO,
    ['// inner', '// inner, reworded'],
    ['/* c */', '/* the name */'],
    ['\ts.Count += by', '\ts.Count += by // step']
  ),
  body: edit(
    GO,
    ['" + name', '" + name + "!"'],
    ['s.Count += by', 's.Count -= by'],
    ['B = "x"', 'B = "y"']
  ),
};
stability('go func Greet', 'svc/a.go', 'svc/a.go#Greet', goVariants);
stability('go method Store.Bump', 'svc/a.go', 'svc/a.go#Store.Bump', goVariants);
stability('go grouped const B', 'svc/a.go', 'svc/a.go#B', goVariants);
/** `src` with marker lines for region `name` before the line matching `first` and after the line matching `last`. */
function marked(src: string, name: string, first: RegExp, last: RegExp, lead: string): string {
  const lines = src.split('\n');
  const a = lines.findIndex((l) => first.test(l));
  const b = lines.findLastIndex((l) => last.test(l));
  if (a < 0 || b < a) throw new Error(`fixture markers did not land for region ${name}`);
  lines.splice(b + 1, 0, `${lead} docs-proof-end: ${name}`);
  lines.splice(a, 0, `${lead} docs-proof: ${name}`);
  return lines.join('\n');
}
const regionOf = (v: Variants, mark: (src: string) => string): Variants => ({
  base: mark(v.base),
  whitespace: mark(v.whitespace),
  comment: mark(v.comment),
  body: mark(v.body),
});
// Region `bump` wraps Store.Bump; every goVariants edit to Bump's body lands inside it.
stability(
  'go region bump',
  'svc/a.go',
  'svc/a.go#region:bump',
  regionOf(goVariants, (src) => marked(src, 'bump', /^func \(s \*Store\) Bump/, /^}$/, '//'))
);
// Lines 13-16 are Store.Bump; every goVariants edit keeps each line where it was.
stability('go range 13-16', 'svc/a.go', 'svc/a.go:13-16', goVariants);
check(
  'go: a `//` inside a string is content, so editing it moves the hash',
  hashOf('svc/a.go', edit(GO, ['not a comment', 'not a remark']), 'svc/a.go#Greet') !==
    hashOf('svc/a.go', GO, 'svc/a.go#Greet')
);
check('go: a type Store resolves', resolveIn('svc/a.go', GO, 'svc/a.go#Store').status === 'ok');
check(
  'go: a struct field Store.Count resolves',
  resolveIn('svc/a.go', GO, 'svc/a.go#Store.Count').status === 'ok'
);
check(
  'go: a func returning interface{} spans its whole body',
  (() => {
    const r = resolveIn(
      'svc/b.go',
      'package p\n\nfunc F() interface{} {\n\treturn 1\n}\n\nfunc G() {}\n',
      'svc/b.go#F'
    );
    return r.status === 'ok' && r.spans[0]?.startLine === 3 && r.spans[0].endLine === 5;
  })()
);

// ---- Python -------------------------------------------------------------------------------------------------------

const PY = fixture('sample.py.txt');
/** PY with the class body (0-based lines 9 to 15) re-indented from 4 to 2 spaces per level. */
const pyHalfIndent = PY.split('\n')
  .map((l, i) => (i >= 9 && i <= 15 ? l.replace(/^ +/, (s) => ' '.repeat(s.length / 2)) : l))
  .join('\n');
const pyVariants: Variants = {
  base: PY,
  whitespace: edit(
    pyHalfIndent,
    ['def greet(name):', 'def greet( name ):'],
    ['self.count += by', 'self.count+=by\n']
  ),
  comment: edit(
    PY,
    ['# inner', '# inner, reworded'],
    ['# trailing', ''],
    ['        return self.count', '        # the total\n        return self.count']
  ),
  // The bump body change is an indentation move: the return enters the `if` block. Collapsing every whitespace run
  // would hash both versions the same, and Python's indentation is syntax, so it must move.
  body: edit(
    PY,
    ['" + name', '" + name + "!"'],
    ['        return self.count', '            return self.count']
  ),
};
stability('py def greet', 'tool/a.py', 'tool/a.py#greet', pyVariants);
stability('py method Store.bump', 'tool/a.py', 'tool/a.py#Store.bump', pyVariants);
// Region `bump` wraps Store.bump with `#` markers at column 0, legal anywhere in a Python class body.
stability(
  'py region bump',
  'tool/a.py',
  'tool/a.py#region:bump',
  regionOf(pyVariants, (src) => marked(src, 'bump', /def bump\(/, /return self\.count/, '#'))
);
// Lines 10-13 are Store.bump. pyVariants adds lines, so the range case uses edits that keep every line where it was.
stability('py range 10-13', 'tool/a.py', 'tool/a.py:10-13', {
  base: PY,
  whitespace: edit(pyHalfIndent, ['self.count += by', 'self.count+=by']),
  comment: edit(PY, ['self.count += by', 'self.count += by  # step']),
  body: pyVariants.body,
});
check(
  'py: a sibling method edit leaves Store.bump alone',
  hashOf('tool/a.py', edit(PY, ['        pass', '        return 1']), 'tool/a.py#Store.bump') ===
    hashOf('tool/a.py', PY, 'tool/a.py#Store.bump')
);
check(
  'py: a `#` inside a string is content, so editing it moves the hash',
  hashOf('tool/a.py', edit(PY, ['not a comment', 'not a remark']), 'tool/a.py#greet') !==
    hashOf('tool/a.py', PY, 'tool/a.py#greet')
);
check(
  'py: a module assignment LIMIT resolves',
  resolveIn('tool/a.py', PY, 'tool/a.py#LIMIT').status === 'ok'
);
check(
  'py: a def spans its block and stops at the dedent (lines 4-6)',
  (() => {
    const r = resolveIn('tool/a.py', PY, 'tool/a.py#greet');
    return r.status === 'ok' && r.spans[0]?.startLine === 4 && r.spans[0].endLine === 6;
  })()
);

// ---- missing ------------------------------------------------------------------------------------------------------

function missing(label: string, file: string, src: string, ref: string, reason: string): void {
  const r = resolveIn(file, src, ref);
  check(
    `missing: ${label} is a missing resolution (${reason})`,
    r.status === 'missing' && r.reason === reason,
    JSON.stringify(r)
  );
}
missing('a missing file', 'src/a.ts', TS, 'src/gone.ts#greet', 'file');
missing('a missing symbol', 'src/a.ts', TS, 'src/a.ts#farewell', 'symbol');
missing('a missing member', 'src/a.ts', TS, 'src/a.ts#Store.drain', 'symbol');
missing('a missing region', 'src/a.ts', TS, 'src/a.ts#region:run-phase', 'region');
missing(
  'a region with no end marker',
  'src/a.ts',
  edit(TS, ['// docs-proof-end: run-status', '']),
  'src/a.ts#region:run-status',
  'region'
);
missing(
  'a region marked twice',
  'src/a.ts',
  `${TS}// docs-proof: run-status\nconst y = 1;\n// docs-proof-end: run-status\n`,
  'src/a.ts#region:run-status',
  'region'
);
missing(
  'an empty region',
  'src/a.ts',
  '// docs-proof: e\n\n// docs-proof-end: e\n',
  'src/a.ts#region:e',
  'region'
);
missing(
  'a comment-only region',
  'src/a.ts',
  '// docs-proof: e\n// just words\n// docs-proof-end: e\n',
  'src/a.ts#region:e',
  'region'
);
missing('a range past the end of the file', 'src/a.ts', TS, 'src/a.ts:20-90', 'range');
missing('a missing go func', 'svc/a.go', GO, 'svc/a.go#Farewell', 'symbol');
missing('a missing go method', 'svc/a.go', GO, 'svc/a.go#Store.Drain', 'symbol');
missing('a missing python def', 'tool/a.py', PY, 'tool/a.py#Store.drain', 'symbol');
missing(
  'a symbol in a file with no symbol resolver',
  'conf/a.yml',
  'a: 1\n',
  'conf/a.yml#a',
  'unsupported'
);
missing('a missing json key', 'conf/a.json', '{"a": 1}\n', 'conf/a.json#a.b', 'symbol');
missing('an unparseable json file', 'conf/a.json', '{"a": \n', 'conf/a.json#a', 'parse');
missing(
  'an unparseable TypeScript file',
  'src/b.ts',
  'export function (',
  'src/b.ts#greet',
  'parse'
);
missing('a ref escaping the tree', 'src/a.ts', TS, '../outside.ts#greet', 'ref');
{
  // A symlink inside the tree pointing at a file outside it reads as no file; a link that stays inside still reads.
  const outside = fs.mkdtempSync(path.join(tmp, 'outside-'));
  fs.writeFileSync(path.join(outside, 'secret.ts'), TS);
  const root = fs.mkdtempSync(path.join(tmp, 'tree-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/a.ts'), TS);
  fs.symlinkSync(path.join(outside, 'secret.ts'), path.join(root, 'src/out.ts'));
  fs.symlinkSync(outside, path.join(root, 'linkdir'));
  fs.symlinkSync(path.join(root, 'src/a.ts'), path.join(root, 'src/in.ts'));
  const out = resolveProof('src/out.ts#greet', readerAt(root));
  check(
    'missing: a symlinked file leaving the tree is a missing file',
    out.status === 'missing' && out.reason === 'file',
    JSON.stringify(out)
  );
  const dir = resolveProof('linkdir/secret.ts#greet', readerAt(root));
  check(
    'missing: a file under a symlinked directory leaving the tree is a missing file',
    dir.status === 'missing' && dir.reason === 'file',
    JSON.stringify(dir)
  );
  check(
    'control: a symlink that stays inside the tree still resolves',
    resolveProof('src/in.ts#greet', readerAt(root)).status === 'ok'
  );
}
check(
  'region: a region in a non-code file still resolves (markers in `#` comments)',
  resolveIn(
    'conf/a.yml',
    'a: 1\n# docs-proof: r\nb: 2\n# docs-proof-end: r\n',
    'conf/a.yml#region:r'
  ).status === 'ok'
);

// ---- ref parsing --------------------------------------------------------------------------------------------------

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
check(
  'ref: symbol',
  same(parseRef('a/b.ts#A.b'), { file: 'a/b.ts', kind: 'symbol', path: ['A', 'b'] })
);
check(
  'ref: region',
  same(parseRef('a/b.ts#region:run-status'), { file: 'a/b.ts', kind: 'region', name: 'run-status' })
);
check(
  'ref: range',
  same(parseRef('a/b.ts:383-388'), { file: 'a/b.ts', kind: 'range', start: 383, end: 388 })
);
check(
  'ref: agent: stands for the folder of the server agent',
  same(parseRef('agent:x.go#run'), { file: `${AGENT_DIR}/x.go`, kind: 'symbol', path: ['run'] }) &&
    same(parseRef('agent:x.go:3-4'), {
      file: `${AGENT_DIR}/x.go`,
      kind: 'range',
      start: 3,
      end: 4,
    })
);
check(
  'ref: agent: cannot leave its folder',
  'error' in parseRef('agent:../x.go#run') && 'error' in parseRef('agent:/etc/passwd#x')
);
check('ref: agent: only counts at the start', 'error' in parseRef('x/agent:x.go'));
check(
  'ref: agent: and the written-out path hash the same',
  (() => {
    const read = (f: string): string | undefined =>
      f === `${AGENT_DIR}/x.go` ? 'package m\n\nfunc run() { a() }\n' : undefined;
    const short = resolveProof('agent:x.go#run', read);
    const long = resolveProof(`${AGENT_DIR}/x.go#run`, read);
    return short.status === 'ok' && long.status === 'ok' && short.hash === long.hash;
  })()
);
check('ref: a bare path is refused', 'error' in parseRef('a/b.ts'));
check('ref: an inverted range is refused', 'error' in parseRef('a/b.ts:9-3'));
check('ref: an absolute path is refused', 'error' in parseRef('/etc/passwd#x'));
check('ref: a parent-directory path is refused', 'error' in parseRef('a/../../b.ts#x'));

// ---- the hash itself ----------------------------------------------------------------------------------------------

check('hash: sha256 truncated to 12 hex', hash12('abc') === 'ba7816bf8f01');

// ---- doc parsing --------------------------------------------------------------------------------------------------

const parse = await loadParser();
const greetHash = hashOf('src/a.ts', TS, 'src/a.ts#greet');
const docRoot = fs.mkdtempSync(path.join(tmp, 'doc-'));
fs.mkdirSync(path.join(docRoot, 'src'));
fs.writeFileSync(path.join(docRoot, 'src/a.ts'), TS);
const DOC = `---
title: Runs
description: The runs page.
category: Guides
proofs:
  - id: greet
    ref: src/a.ts#greet
    hash: ${greetHash}
  - id: statuses
    ref: src/a.ts#region:run-status
    hash: '000000000000'
  - id: gone
    ref: src/a.ts#farewell
    hash: '111111111111'
---

# Runs

## Greeting
<!-- proof: greet -->
Every run greets.

\`\`\`md
## Not a heading
<!-- proof: phantom -->
\`\`\`

## Statuses

<!-- proof: statuses, ghost -->
A run ends ok or failed.

### Farewell
<!-- proof: gone -->

## Unproven
Nothing binds this one.
<!-- proof: greet -->
`;
const doc = parseProofDoc(DOC, parse);
check('doc: three proofs declared', doc.proofs.length === 3, JSON.stringify(doc.proofs));
check(
  'doc: headings inside a code fence are not sections',
  doc.sections.map((s) => s.heading).join('|') === 'Runs|Greeting|Statuses|Farewell|Unproven',
  doc.sections.map((s) => s.heading).join('|')
);
check(
  'doc: a comment after a blank line still binds (Statuses)',
  doc.sections.find((s) => s.heading === 'Statuses')?.proofIds.join(',') === 'statuses,ghost'
);
check(
  'doc: an unbound H2 has no proof ids',
  doc.sections.find((s) => s.heading === 'Unproven')?.proofIds.length === 0
);
check(
  'doc: a section text runs to the next heading of the same or a higher level',
  /A run ends ok or failed\.[\s\S]*### Farewell/.test(
    doc.sections.find((s) => s.heading === 'Statuses')?.text ?? ''
  ) && !/## Unproven/.test(doc.sections.find((s) => s.heading === 'Statuses')?.text ?? '')
);
const findings = checkProofDoc(doc, readerAt(docRoot));
const kinds = (k: string) => findings.filter((f) => f.kind === k);
check(
  'check: the unchanged proof is ok',
  kinds('ok').some((f) => f.proofId === 'greet'),
  JSON.stringify(findings)
);
check(
  'check: a moved hash is changed, with both hashes',
  kinds('changed').some(
    (f) =>
      f.proofId === 'statuses' &&
      f.oldHash === '000000000000' &&
      /^[0-9a-f]{12}$/.test(f.newHash ?? '')
  )
);
check(
  'check: a missing symbol is missing',
  kinds('missing').some((f) => f.proofId === 'gone')
);
check(
  'check: a section comment naming an undeclared proof id fails',
  kinds('undeclared').some((f) => f.proofId === 'ghost' && f.section === 'Statuses')
);
check(
  'check: a proof comment inside a code fence is ignored',
  !findings.some((f) => f.proofId === 'phantom')
);
const strayLine = DOC.split('\n').lastIndexOf('<!-- proof: greet -->') + 1;
check(
  'check: a proof comment not right under a heading is a stray finding',
  kinds('stray').length === 1 && kinds('stray')[0]?.line === strayLine,
  JSON.stringify(kinds('stray'))
);

{
  const bad = parseProofDoc(
    [
      '---',
      'title: T',
      'proofs:',
      '  - id: a',
      '    ref: src/a.ts#greet',
      '    hash: XYZ',
      '  - id: a',
      '    ref: src/a.ts#greet',
      `    hash: ${greetHash}`,
      '  - id: b',
      '    ref: src/a.ts',
      `    hash: ${greetHash}`,
      '  - id: c',
      '    ref: src/a.ts#greet',
      `    hash: ${greetHash}`,
      '---',
      '## A',
      '<!-- proof: a, b -->',
      '',
    ].join('\n'),
    parse
  );
  const f = checkProofDoc(bad, readerAt(docRoot));
  const malformed = f.filter((x) => x.kind === 'malformed');
  check(
    'check: a hash that is not 12 hex is malformed',
    malformed.some((x) => /hash/.test(x.detail)),
    JSON.stringify(malformed)
  );
  const numeric = parseProofDoc(
    `---\ntitle: T\nproofs:\n  - id: n\n    ref: src/a.ts#greet\n    hash: 123456789012\n---\n## A\n<!-- proof: n -->\n`,
    parse
  );
  check(
    'check: an unquoted all-digit hash (YAML reads a number) is malformed, with the fix named',
    checkProofDoc(numeric, readerAt(docRoot)).some(
      (x) => x.kind === 'malformed' && /quote/.test(x.detail)
    )
  );
  check(
    'check: a duplicate proof id is malformed',
    malformed.some((x) => /duplicate/.test(x.detail))
  );
  check(
    'check: a ref with no #symbol, region or range is malformed',
    malformed.some((x) => x.proofId === 'b')
  );
  const und = f.filter((x) => x.kind === 'undeclared');
  check(
    'check: a section binding a malformed declaration says it is malformed, not undeclared',
    und.some(
      (x) => x.proofId === 'b' && /malformed/.test(x.detail) && !/does not declare/.test(x.detail)
    ),
    JSON.stringify(und)
  );
  check(
    'control: ...while a truly undeclared id still says the front matter does not declare it',
    kinds('undeclared').some((x) => x.proofId === 'ghost' && /does not declare/.test(x.detail))
  );
  check(
    'check: a declared proof no section binds is unbound',
    f.some((x) => x.kind === 'unbound' && x.proofId === 'c')
  );
}
{
  // CONTROL: a page with no proofs and no proof comments yields no finding at all.
  const plain = parseProofDoc('---\ntitle: T\ndescription: D\n---\n\n## A\nText.\n', parse);
  const f = checkProofDoc(plain, readerAt(docRoot));
  check('control: a page with no proofs has no findings', f.length === 0, JSON.stringify(f));
  check(
    'control: ...and its H2 is listed as a section with no proofs',
    plain.sections.length === 1 && plain.sections[0]?.proofIds.length === 0
  );
}
{
  const notList = parseProofDoc('---\ntitle: T\nproofs: nope\n---\n', parse);
  check(
    'check: a `proofs` that is not a list is malformed',
    checkProofDoc(notList, readerAt(docRoot)).some((x) => x.kind === 'malformed')
  );
  const empty = parseProofDoc('---\ntitle: T\n---\n## A\n<!-- proof: -->\n', parse);
  check(
    'check: a proof comment naming no id is malformed',
    checkProofDoc(empty, readerAt(docRoot)).some((x) => x.kind === 'malformed')
  );
}

// ---- the proof comment of an .mdx page ----------------------------------------------------------------------------
{
  const MDX = DOC.replace(/<!-- (proof: .*?) -->/g, '{/* $1 */}');
  const mdx = parseProofDoc(MDX, parse, 'mdx');
  check(
    'mdx: the page reads as its .md twin, section by section',
    MDX !== DOC &&
      JSON.stringify(mdx.sections.map((s) => [s.heading, s.proofIds, s.bindLine])) ===
        JSON.stringify(doc.sections.map((s) => [s.heading, s.proofIds, s.bindLine])),
    JSON.stringify(mdx.sections)
  );
  check(
    'mdx: a proof comment not right under a heading is a stray, on its line',
    mdx.problems.length === 1 &&
      mdx.problems[0]?.kind === 'stray' &&
      mdx.problems[0].line === strayLine,
    JSON.stringify(mdx.problems)
  );
  const page = (comment: string) => `---\ntitle: T\n---\n## A\n${comment}\nText.\n`;
  const read = (comment: string, kind: 'md' | 'mdx') => {
    const d = parseProofDoc(page(comment), parse, kind);
    return `${d.sections[0]?.proofIds.join() ?? ''}|${d.problems.map((p) => `${p.kind}:${p.line}`).join()}`;
  };
  const html = '<!-- proof: a, b -->';
  const jsx = '{/* proof: a, b */}';
  const cases: [string, string, 'md' | 'mdx', string][] = [
    ['mdx: {/* proof */} binds', jsx, 'mdx', 'a,b|'],
    ['control: the HTML form binds in .md', html, 'md', 'a,b|'],
    ['mdx: the HTML form is malformed and binds nothing', html, 'mdx', '|malformed:5'],
    ['md: the MDX form is malformed and binds nothing', jsx, 'md', '|malformed:5'],
    ['mdx: a comment that shares its line is a stray', `Text ${jsx}`, 'mdx', '|stray:5'],
    [
      'mdx: a space inside the braces is a stray, not silence',
      '{ /* proof: a */ }',
      'mdx',
      '|stray:5',
    ],
    ['mdx: a comment naming no id is malformed', '{/* proof: */}', 'mdx', '|malformed:5'],
    ['control: another comment is no proof comment', '{/* a note */}', 'mdx', '|'],
    ['mdx: the HTML form inside a fence is ignored', `\`\`\`md\n${html}\n\`\`\``, 'mdx', '|'],
  ];
  for (const [name, comment, kind, want] of cases)
    check(name, read(comment, kind) === want, read(comment, kind));
}

const total = passed + failed;
if (total === 0) {
  console.error('FAIL no case ran, so this harness proved nothing');
  process.exit(1);
}
console.log(
  `${failed === 0 ? 'ok' : 'FAILED'}: ${passed} of ${total} docs-proof resolver case(s) passed`
);
process.exit(failed === 0 ? 0 : 1);

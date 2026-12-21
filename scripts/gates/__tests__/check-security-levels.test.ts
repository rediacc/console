/**
 * Controls for the root-only organizations columns that check-security-levels.ts excuses as "not an org-set value".
 *
 *   npx tsx scripts/gates/__tests__/check-security-levels.test.ts
 *
 * Run with tsx, not vitest (the root vitest config refuses root runs). Each excused root switch is pinned in
 * DERIVED_COLUMN_WRITERS to the files that write it, and derivedWriteFindings reads the account sources; a route an
 * owner can call that writes one of them must be flagged, and EVERY named writer must stay clean (a pinned list of
 * two writers is two exemptions, so the second is exercised as much as the first). A named writer that is a route
 * file must be root-gated: rootGateFindings refuses an exempt route an owner could call.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DERIVED_COLUMN_WRITERS,
  derivedWriteFindings,
  HONO_CHAIN_MEMBERS,
  HONO_INERT_MEMBERS,
  HONO_REFUSED_MEMBERS,
  HONO_ROUTE_MEMBERS,
  rootGateFindings,
} from '../check-security-levels.js';

const ROOT_SWITCHES: Readonly<Record<string, string>> = {
  'organizations.retention_hold_at': 'retentionHoldAt',
  'organizations.retention_hold_by': 'retentionHoldBy',
  'organizations.retention_hold_reason': 'retentionHoldReason',
  'organizations.free_limits_suspended_at': 'freeLimitsSuspendedAt',
  'organizations.free_limits_suspended_by': 'freeLimitsSuspendedBy',
  'organizations.abuse_pool_id': 'abusePoolId',
};

for (const [ref, key] of Object.entries(ROOT_SWITCHES)) {
  const d = DERIVED_COLUMN_WRITERS[ref];
  assert.ok(d, `${ref} is excused as a root switch but not pinned to its writers`);
  assert.deepEqual(d.keys, [key], `${ref} watches the wrong key`);
  assert.ok(d.writers.length > 0, `${ref} pins no writer`);
  const ownerRoute = 'src/routes/org-settings.ts';
  const sources = new Map([
    ...d.writers.map((writer): [string, string] => [
      writer,
      `await db.update(organizations).set({ ${key}: x });`,
    ]),
    [ownerRoute, `await db.update(organizations).set({ ${key}: x });`],
    ['src/routes/clean.ts', `const v = row.${key};`],
  ]);
  const findings = derivedWriteFindings(sources).filter((f) => f.startsWith(`${ref} `));
  assert.equal(
    findings.length,
    1,
    `${ref}: only the owner route may be flagged, every pinned writer (${d.writers.join(', ')}) stays clean: ${findings.join(' | ')}`
  );
  assert.ok(findings[0]?.includes(ownerRoute), `${ref}: the finding names the owner route`);
  for (const writer of d.writers) {
    const alone = derivedWriteFindings(
      new Map([[writer, `await db.update(organizations).set({ ${key}: x });`]])
    ).filter((f) => f.startsWith(`${ref} `));
    assert.deepEqual(alone, [], `${ref}: pinned writer ${writer} must stay clean`);
  }
  const sql = new Map([
    [ownerRoute, `UPDATE organizations SET ${ref.split('.')[1]} = now() WHERE id = $1`],
  ]);
  assert.equal(
    derivedWriteFindings(sql).filter((f) => f.startsWith(`${ref} `)).length,
    1,
    `${ref}: a raw SQL owner write must be flagged`
  );
}
console.log(
  `check-security-levels root-switch controls: ${Object.keys(ROOT_SWITCHES).length} columns OK`
);

// A pinned route writer must be root-gated. `gated` is the shape of src/routes/root-abuse.ts.
const gated = `
import { Hono } from 'hono';
export function r() {
  const app = new Hono();
  const auth = rootAuth();
  const root = requireRole('root');
  const elevated = requireElevated();
  app.get('/a', auth, root, responds(x), async (c) => c.json(1));
  for (const action of ['x', 'y'] as const) {
    app.post(\`/a/\${action}\`, auth, root, elevated, responds(x), async (c) => c.json(2));
  }
  return app;
}`;
const routeWriters = [
  ...new Set(
    Object.values(DERIVED_COLUMN_WRITERS).flatMap((d) =>
      d.writers.filter((w) => w.startsWith('src/routes/'))
    )
  ),
];
assert.ok(
  routeWriters.length > 0,
  'no pinned route writer: the root-gate control would be vacuous'
);
const gateOf = (text: string): string[] =>
  rootGateFindings(new Map(routeWriters.map((w): [string, string] => [w, text])));
assert.deepEqual(gateOf(gated), [], 'a route file behind rootAuth and requireRole(root) is clean');
const plants: Record<string, string> = {
  'a route without the root role': gated.replace("'/a', auth, root,", "'/a', auth,"),
  'a route without root auth': gated.replace("'/a', auth, root,", "'/a', root,"),
  'a second route left ungated': gated.replace(
    /app\.post\([^\n]*\n/,
    'app.post(`/b`, responds(x), async (c) => c.json(2));\n'
  ),
  'a file that never binds rootAuth': gated.replace('const auth = rootAuth();', 'const auth = x;'),
  "a file that never binds requireRole('root')": gated.replace(
    "requireRole('root')",
    "requireRole('admin')"
  ),
  'a file with no route':
    "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');",
  'an ungated route on a second Hono instance': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', responds(x), async (c) => c.json(3));\n  app.route('/s', sub);\n  return app;"
  ),
  'a named-function handler followed by a bare root use': gated.replace(
    '  return app;',
    "  app.get('/n', auth, namedHandler);\n  foo(root);\n  return app;"
  ),
  'an ungated route chained onto a gated one': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, async (c) => c.json(1)).post('/d', async (c) => c.json(2));\n  return app;"
  ),
  'a gate named only inside the handler body': gated.replace(
    '  return app;',
    "  app.post('/e', responds(x), async (c) => { use(auth, root); });\n  return app;"
  ),
  'a gate listed after the handler': gated.replace(
    '  return app;',
    "  app.post('/f', async (c) => c.json(1), auth, root);\n  return app;"
  ),
  'a route on an alias of the app': gated.replace(
    '  return app;',
    "  const api = app.basePath('/v');\n  api.get('/g', async (c) => c.json(1));\n  return app;"
  ),
  'an ungated route chained after a mount': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  app.route('/s', sub).get('/h', async (c) => c.json(1));\n  return app;"
  ),
  'an ungated route chained after basePath': gated.replace(
    '  return app;',
    "  app.basePath('/v').get('/i', async (c) => c.json(1));\n  return app;"
  ),
  'a mounted app this file cannot see': gated.replace(
    '  return app;',
    "  app.route('/m', importedRoutes());\n  return app;"
  ),
  'an unbound Hono instance': gated.replace(
    '  return app;',
    "  return new Hono().get('/z', async (c) => c.json(1));"
  ),
  'an ungated route chained after a line comment': gated.replace(
    '  return app;',
    "  app\n    .get('/c', auth, root, h)\n    // a note (with a paren\n    .post('/d', h);\n  return app;"
  ),
  'an ungated route chained after a block comment': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, h) /* a note */ .post('/d', h);\n  return app;"
  ),
  'an ungated route chained by optional chaining': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, h)?.post('/d', h);\n  return app;"
  ),
  'a comment between the instance and its route call': gated.replace(
    '  return app;',
    "  app /* a note */ .post('/l', h);\n  return app;"
  ),
  'a mount of a handler this file cannot see': gated.replace(
    '  return app;',
    "  app.mount('/m', importedHandler);\n  return app;"
  ),
  'a mount of a same-file instance with an option handler': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', auth, root, h);\n  app.mount('/m', sub.fetch, { optionHandler: (c) => x });\n  return app;"
  ),
  'an ungated route chained after a mount()': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  app.mount('/m', sub.fetch).get('/h', h);\n  return app;"
  ),
  'an ungated query route': gated.replace('  return app;', "  app.query('/q', h);\n  return app;"),
  'an ungated options route': gated.replace(
    '  return app;',
    "  app.options('/o', h);\n  return app;"
  ),
  'a not-found handler': gated.replace(
    '  return app;',
    '  app.notFound((c) => c.json(1));\n  return app;'
  ),
  'an error handler': gated.replace(
    '  return app;',
    '  app.onError((e, c) => c.json(1));\n  return app;'
  ),
  'a route added on the router itself': gated.replace(
    '  return app;',
    "  app.router.add('POST', '/r', h);\n  return app;"
  ),
  'a route added by computed member access': gated.replace(
    '  return app;',
    "  app['post']('/k', h);\n  return app;"
  ),
  'an ungated route on a factory-built instance': gated.replace(
    '  return app;',
    "  const f = createFactory().createApp();\n  f.get('/y', h);\n  return app;"
  ),
  'an instance handed to a helper the scan cannot follow': gated.replace(
    '  return app;',
    '  registerMore(app);\n  return app;'
  ),
  'an instance stored where the scan cannot follow it': gated.replace(
    '  return app;',
    '  holder.app = app;\n  return app;'
  ),
  'an ungated route chained by computed member after a route call': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, h)['post']('/d', h);\n  return app;"
  ),
  'an ungated route chained by optional computed member': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, h)?.['post']('/d', h);\n  return app;"
  ),
  'an instance handed to a helper inside a mount argument': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', auth, root, h);\n  app.mount(register(app), sub.fetch);\n  return app;"
  ),
  'an instance handed to a helper inside a route() path': gated.replace(
    '  return app;',
    '  const sub = new Hono();\n  app.route(register(app), sub);\n  return app;'
  ),
  'a middleware ahead of the gates': gated.replace(
    "'/a', auth, root,",
    "'/a', earlyExit, auth, root,"
  ),
  'a spread argument hiding middleware': gated.replace(
    "'/a', auth, root,",
    "'/a', ...early, auth, root,"
  ),
  'a gate name shadowed by a parameter': gated.replace(
    '  return app;',
    "  const reg = (auth) => app.get('/s', auth, root, h);\n  return app;"
  ),
  'a route method read off the instance and called detached': gated.replace(
    '  return app;',
    "  const g = app.get;\n  g('/d', h);\n  return app;"
  ),
  'an instance destructured': gated.replace(
    '  return app;',
    '  const { post } = app;\n  return app;'
  ),
  'an instance returned from an inner arrow': gated.replace(
    '  return app;',
    '  const leak = () => app;\n  return app;'
  ),
  'a subclass of Hono': gated.replace(
    '  return app;',
    '  class Sub extends Hono {}\n  return app;'
  ),
  'a Hono imported under another name': gated
    .replace('  return app;', "  const other = new H();\n  other.get('/o', h);\n  return app;")
    .replace('\nexport function r()', "\nimport { Hono as H } from 'hono';\nexport function r()"),
  'an instance a helper function returns, routed on the call': gated.replace(
    '  return app;',
    "  function make() {\n    return new Hono();\n  }\n  make().get('/x', h);\n  return app;"
  ),
  'the app a helper function returns, routed on a binding of the call': gated.replace(
    '  return app;',
    "  function again() {\n    return app;\n  }\n  const more = again();\n  more.post('/x', h);\n  return app;"
  ),
  'an instance a block-bodied arrow returns, routed on the call': gated.replace(
    '  return app;',
    "  const make = () => {\n    return new Hono();\n  };\n  make().get('/x', h);\n  return app;"
  ),
  'an instance returned from a function bound to no name': gated.replace(
    '  return app;',
    '  [1].map(function () {\n    return app;\n  });\n  return app;'
  ),
  'an instance returned from a method': gated.replace(
    '  return app;',
    '  const o = { m() {\n    return app;\n  } };\n  return app;'
  ),
  'a helper that returns an instance, handed along as a value': gated.replace(
    '  return app;',
    '  function make() {\n    return app;\n  }\n  register(make);\n  return app;'
  ),
  'a helper that returns an instance, its name shadowed by a parameter': gated.replace(
    '  return app;',
    "  function make() {\n    return app;\n  }\n  const reg = (make) => make().get('/x', auth, root, h);\n  return app;"
  ),
  'an instance a helper returns, the helper never called': gated.replace(
    '  return app;',
    '  function make() {\n    return new Hono();\n  }\n  return app;'
  ),
  'an instance a helper returns, its call discarded': gated.replace(
    '  return app;',
    '  function make() {\n    return new Hono();\n  }\n  make();\n  return app;'
  ),
  'an instance a helper returns, routed and its call discarded': gated.replace(
    '  return app;',
    "  function make() {\n    return new Hono();\n  }\n  make().get('/x', auth, root, h);\n  return app;"
  ),
  'an instance an exported helper returns, its caller out of sight': gated.replace(
    '\nexport function r()',
    '\nexport function make() {\n  return new Hono();\n}\nexport function r()'
  ),
  'an instance built at depth and bound to no name': gated.replace(
    '  return app;',
    '  if (x) {\n    new Hono();\n  }\n  return app;'
  ),
  'an instance a helper returns, the helper exported by a specifier': `${gated}\nfunction make() {\n  return new Hono();\n}\nconst m = make();\nexport { make };`,
  'an instance passed through two helpers, the outer call discarded': gated.replace(
    '  return app;',
    '  function a() {\n    return new Hono();\n  }\n  function b() {\n    return a();\n  }\n  b();\n  return app;'
  ),
  'an instance a default-exported function returns': `${gated}\nexport default function () {\n  return new Hono();\n}`,
  // Review dfb54140: a helper whose instance is the body of an expression-bodied arrow, or one branch of a
  // conditional, logical or sequence value, never becomes a factory; the bare use is refused where it sits.
  'an instance an expression-bodied arrow builds, routed on the call': gated.replace(
    '  return app;',
    "  const make = () => new Hono();\n  make().get('/x', h);\n  return app;"
  ),
  'the app an expression-bodied arrow yields, routed on the call': gated.replace(
    '  return app;',
    "  const make = () => app;\n  make().get('/x', h);\n  return app;"
  ),
  'the app one branch of a returned conditional yields, routed on the call': gated.replace(
    '  return app;',
    "  function make() {\n    return x ? app : y;\n  }\n  make().get('/x', h);\n  return app;"
  ),
  'an instance one branch of an arrow conditional builds, routed on the call': gated.replace(
    '  return app;',
    "  const make = () => (x ? new Hono() : y);\n  make().get('/x', h);\n  return app;"
  ),
  'the app a returned ?? yields, routed on the call': gated.replace(
    '  return app;',
    "  function make() {\n    return x ?? app;\n  }\n  make().get('/x', h);\n  return app;"
  ),
  'the app a returned || yields, routed on the call': gated.replace(
    '  return app;',
    "  function make() {\n    return x || app;\n  }\n  make().get('/x', h);\n  return app;"
  ),
  'the app a returned sequence yields, routed on the call': gated.replace(
    '  return app;',
    "  function make() {\n    return (x, app);\n  }\n  make().get('/x', h);\n  return app;"
  ),
  'the app a conditional binds, routed on the binding': gated.replace(
    '  return app;',
    "  const pick = x ? app : y;\n  pick.get('/x', h);\n  return app;"
  ),
  'a gate name shadowed by an enum': gated.replace(
    '  return app;',
    "  {\n    enum root { A }\n    app.get('/s', auth, root, h);\n  }\n  return app;"
  ),
  'a gate name shadowed by an import-equals in a namespace': gated.replace(
    '\nexport function r()',
    '\nnamespace N {\n  import auth = X.y;\n}\nexport function r()'
  ),
  'a gate name shadowed by a namespace': gated.replace(
    '\nexport function r()',
    '\nnamespace root {\n  export const x = 1;\n}\nexport function r()'
  ),
};
// Every plant is judged before the assertion, so one red names every hole at once.
const missed: string[] = [];
for (const [name, text] of Object.entries(plants)) {
  assert.notEqual(text, gated, `${name}: the plant did not change the source`);
  const found = gateOf(text);
  if (
    found.length !== routeWriters.length ||
    !routeWriters.every((writer) => found.some((f) => f.includes(writer)))
  )
    missed.push(`${name}: got ${JSON.stringify(found)}`);
}
assert.deepEqual(missed, [], 'every plant must be refused for every pinned route writer, by name');
const controls: Record<string, string> = {
  'a gated route on a second, mounted Hono instance': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', auth, root, async (c) => c.json(3));\n  app.route('/s', sub);\n  return app;"
  ),
  'a gated route with a named-function handler': gated.replace(
    '  return app;',
    "  app.get('/n', auth, root, namedHandler); // a trailing comment (with a paren\n  return app;"
  ),
  'a gated chain': gated.replace(
    '  return app;',
    "  app.get('/c', auth, root, async (c) => c.json(')')).post('/d', auth, root, h);\n  return app;"
  ),
  'a gated chain with a comment between its calls': gated.replace(
    '  return app;',
    "  app\n    .get('/c', auth, root, h) /* a note */\n    // a line note (with a paren\n    .post('/d', auth, root, h);\n  return app;"
  ),
  'a gated route on a same-file instance mounted with mount()': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', auth, root, h);\n  app.mount('/s', sub.fetch);\n  app.mount('/t', sub);\n  return app;"
  ),
  'instance names and members inside comments and strings': gated.replace(
    '  return app;',
    "  // app.notFound(h) and app.router are named here, and so is new Hono()\n  const note = 'app.onError(h); registerMore(app)';\n  return app;"
  ),
  'a gated optional chain through a cast': gated.replace(
    '  return app;',
    "  (app as Hono).get('/c', root, auth, h)?.post('/d', auth, root, h);\n  return app;"
  ),
  'a gated mount() and route() beside a gated chained route': gated.replace(
    '  return app;',
    "  const sub = new Hono();\n  sub.get('/x', auth, root, h);\n  app.mount('/m', sub.fetch).get('/y', auth, root, h);\n  app.route('/r', sub);\n  return app;"
  ),
  'a gated use() with a path and a typeof the instance': gated.replace(
    '  return app;',
    "  app.use('/p/*', auth, root, elevated);\n  const t: typeof app | undefined = undefined;\n  return app;"
  ),
  'the Hono type named in a signature': gated.replace(
    '  return app;',
    "  const name = (x: Hono): string => 'n';\n  return app;"
  ),
  'an exported instance and a test request': gated.replace(
    '  return app;',
    "  void app.request('/a');\n  return app;"
  ),
  'a gated helper that builds a sub-app, mounted by its call': gated.replace(
    '  return app;',
    "  function sub() {\n    const s = new Hono();\n    s.get('/x', auth, root, h);\n    return s;\n  }\n  app.route('/s', sub());\n  sub().post('/y', root, auth, h);\n  return app;"
  ),
  'a gated helper whose returned instance is bound, then mounted': gated.replace(
    '  return app;',
    "  function make() {\n    return new Hono();\n  }\n  const s = make();\n  s.get('/x', auth, root, h);\n  app.route('/s', s);\n  return app;"
  ),
  'a named top-level instance': gated
    .replace('  const app = new Hono();\n', '')
    .replace('\nexport function r()', '\nconst app = new Hono();\nexport function r()'),
  'expression-bodied arrows, conditionals and logicals that yield no instance': gated.replace(
    '  return app;',
    "  const pickPath = () => (x ? '/a' : '/b');\n  const limit = x ?? 10;\n  const label = (y || 'none') && 'set';\n  app.get('/p', auth, root, async (c) => c.json(pickPath() ? limit : label));\n  return app;"
  ),
  'a helper that returns the app, gated where its call is routed': gated.replace(
    '  return app;',
    "  const same = () => {\n    return app;\n  };\n  same().get('/z', auth, root, h);\n  return app;"
  ),
};
for (const [name, text] of Object.entries(controls)) {
  assert.notEqual(text, gated, `${name}: the control did not change the source`);
  assert.deepEqual(gateOf(text), [], `${name}: a root-gated file must stay clean`);
}
assert.deepEqual(
  rootGateFindings(new Map([['src/services/abuse/abuse-admin.service.ts', 'const x = 1;']])),
  [],
  'a service writer is not a route and is not judged by the route gate'
);
console.log(`check-security-levels root-gate controls: ${routeWriters.length} route writer(s) OK`);
// The standalone-selftests runner counts this line (its `controls` pattern): every plant refused and every control clean.
console.log(
  `check-security-levels selftest: ${Object.keys(plants).length + Object.keys(controls).length} plant(s) and control(s) passed`
);

// Every member of the installed hono's Hono class is sorted by the root gate, so an upgrade that adds a way to
// register a handler fails here rather than passing as an unknown member nobody read. Each hono the account
// worker or the root may resolve is read.
const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sorted = new Set<string>([
  ...HONO_ROUTE_MEMBERS,
  ...HONO_CHAIN_MEMBERS,
  ...HONO_INERT_MEMBERS,
  ...HONO_REFUSED_MEMBERS,
]);
const honoTypes = ['node_modules', 'private/account/node_modules']
  .map((dir) => path.join(REPO, dir, 'hono/dist/types/hono-base.d.ts'))
  .filter((file) => fs.existsSync(file));
assert.ok(honoTypes.length > 0, 'no installed hono types: the member sweep would be vacuous');
for (const file of honoTypes) {
  const body = /declare class Hono\b[^{]*\{([\s\S]*?)\n\}/.exec(fs.readFileSync(file, 'utf8'))?.[1];
  assert.ok(body, `${file}: the Hono class body was not found`);
  const members = [
    ...body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/^\s+(?:(?:private|protected|public|readonly|static)\s+)*([#\w$]+)\??\s*[:(<;]/gm),
  ]
    .map((m) => m[1] ?? '')
    .filter((name) => name !== 'constructor');
  assert.ok(members.includes('get') && members.includes('mount'), `${file}: members misread`);
  const unsorted = members.filter((name) => !sorted.has(name));
  assert.deepEqual(unsorted, [], `${file}: Hono members the root gate does not sort`);
}
console.log(`check-security-levels hono member sweep: ${honoTypes.length} hono install(s) OK`);

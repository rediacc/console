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
import {
  DERIVED_COLUMN_WRITERS,
  derivedWriteFindings,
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

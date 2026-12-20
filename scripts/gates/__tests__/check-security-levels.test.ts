/**
 * Controls for the root-only organizations columns that check-security-levels.ts excuses as "not an org-set value".
 *
 *   npx tsx scripts/gates/__tests__/check-security-levels.test.ts
 *
 * Run with tsx, not vitest (the root vitest config refuses root runs). Each excused root switch is pinned in
 * DERIVED_COLUMN_WRITERS to the files that write it, and derivedWriteFindings reads the account sources; a route an
 * owner can call that writes one of them must be flagged, and the named writer must stay clean.
 */
import assert from 'node:assert/strict';
import { DERIVED_COLUMN_WRITERS, derivedWriteFindings } from '../check-security-levels.js';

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
  const writer = d.writers[0] as string;
  const ownerRoute = 'src/routes/org-settings.ts';
  const sources = new Map([
    [writer, `await db.update(organizations).set({ ${key}: x });`],
    [ownerRoute, `await db.update(organizations).set({ ${key}: x });`],
    ['src/routes/clean.ts', `const v = row.${key};`],
  ]);
  const findings = derivedWriteFindings(sources).filter((f) => f.startsWith(`${ref} `));
  assert.equal(findings.length, 1, `${ref}: an owner route writing it must be flagged once`);
  assert.ok(findings[0]?.includes(ownerRoute), `${ref}: the finding names the owner route`);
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

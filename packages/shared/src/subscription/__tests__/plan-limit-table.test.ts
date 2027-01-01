/**
 * PLAN-ui-findings-docs-proof.md PL1 (Design 1): one plan-limit table every surface reads. The floating-licence
 * ranges are PLAN-pricing-plan-model.md R7 (Professional 1-5, Business 1-39, Enterprise 40 and up), one machine per
 * licence, and a new subscription's default `maxActivations` is the bottom of its plan's range.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
  PLAN_CAPS,
  PLAN_LIMITS,
  PLAN_ORDER,
  PLAN_PER_LICENCE_DIMENSIONS,
  PLAN_PRICING,
} from '../constants.js';
import * as subscriptionIndex from '../index.js';
import { getDefaultActivations, PLAN_LIMIT_TABLE } from '../plan-limit-table.js';

describe('PLAN_LIMIT_TABLE floating licences (R7)', () => {
  it('reads Professional 1-5, one machine per licence', () => {
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.floatingLicences).toEqual({ min: 1, max: 5 });
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.machinesPerLicence).toBe(1);
  });

  it('reads Business 1-39, one machine per licence', () => {
    expect(PLAN_LIMIT_TABLE.BUSINESS.floatingLicences).toEqual({ min: 1, max: 39 });
    expect(PLAN_LIMIT_TABLE.BUSINESS.machinesPerLicence).toBe(1);
  });

  it('reads Enterprise 40 and up, open-ended', () => {
    expect(PLAN_LIMIT_TABLE.ENTERPRISE.floatingLicences).toEqual({ min: 40, max: null });
    expect(PLAN_LIMIT_TABLE.ENTERPRISE.machinesPerLicence).toBe(1);
  });

  it('gives Free and Community exactly one machine', () => {
    for (const code of ['FREE', 'COMMUNITY'] as const) {
      expect(PLAN_LIMIT_TABLE[code].floatingLicences, code).toEqual({ min: 1, max: 1 });
      expect(PLAN_LIMIT_TABLE[code].machinesPerLicence, code).toBe(1);
      expect(PLAN_LIMIT_TABLE[code].defaultActivations, code).toBe(1);
    }
  });

  it('keeps Business one licence short of the Enterprise minimum', () => {
    expect(PLAN_LIMIT_TABLE.BUSINESS.floatingLicences.max).toBe(
      PLAN_LIMIT_TABLE.ENTERPRISE.floatingLicences.min - 1
    );
  });
});

describe('PLAN_LIMIT_TABLE is a view of the source constants', () => {
  it('has one row per plan, in PLAN_ORDER', () => {
    expect(Object.keys(PLAN_LIMIT_TABLE)).toEqual([...PLAN_ORDER]);
    for (const code of PLAN_ORDER) expect(PLAN_LIMIT_TABLE[code].code).toBe(code);
  });

  it('carries each plan limits, caps, per-licence dimensions and price unchanged', () => {
    for (const code of PLAN_ORDER) {
      const row = PLAN_LIMIT_TABLE[code];
      expect(row.limits, code).toEqual(PLAN_LIMITS[code]);
      expect(row.caps, code).toEqual(PLAN_CAPS[code]);
      expect(row.perLicence, code).toEqual(PLAN_PER_LICENCE_DIMENSIONS[code]);
      expect(row.pricing, code).toEqual(PLAN_PRICING[code]);
    }
  });

  it('carries the free Professional values on the Professional row only', () => {
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.freeEligible).toMatchObject(FREE_PROFESSIONAL_LIMITS);
    for (const code of PLAN_ORDER.filter((c) => c !== 'PROFESSIONAL')) {
      expect(PLAN_LIMIT_TABLE[code].freeEligible, code).toBeNull();
    }
  });

  it('seeds free Professional with 3 machines active at once, on the Professional row only', () => {
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.freeEligibleActivations).toBe(3);
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.freeEligibleActivations).toBe(
      FREE_PROFESSIONAL_MACHINES_AT_ONCE
    );
    // Paid Professional still starts at one licence; the free ceiling is not the paid default.
    expect(PLAN_LIMIT_TABLE.PROFESSIONAL.defaultActivations).toBe(1);
    for (const code of PLAN_ORDER.filter((c) => c !== 'PROFESSIONAL')) {
      expect(PLAN_LIMIT_TABLE[code].freeEligibleActivations, code).toBeNull();
    }
  });

  it('is read-only', () => {
    expect(Object.isFrozen(PLAN_LIMIT_TABLE)).toBe(true);
    expect(Object.isFrozen(PLAN_LIMIT_TABLE.BUSINESS)).toBe(true);
    expect(Object.isFrozen(PLAN_LIMIT_TABLE.BUSINESS.floatingLicences)).toBe(true);
  });
});

describe('PLAN_LIMIT_TABLE machines (operator order 2026-12-23)', () => {
  it('covers 5 per license over the range of each plan, and counts none without an account', () => {
    const machines = Object.fromEntries(PLAN_ORDER.map((c) => [c, PLAN_LIMIT_TABLE[c].machines]));
    expect(machines).toEqual({
      FREE: null,
      COMMUNITY: { min: 2, max: 2 },
      PROFESSIONAL: { min: 5, max: 25 },
      BUSINESS: { min: 5, max: 195 },
      ENTERPRISE: { min: 200, max: null },
    });
  });

  it('covers 3 on free Professional, on that row only', () => {
    for (const code of PLAN_ORDER) {
      const expected = code === 'PROFESSIONAL' ? 3 : null;
      expect(PLAN_LIMIT_TABLE[code].freeEligibleMachines, code).toBe(expected);
    }
  });
});

describe('the monthly distinct-machine figures beside the table (operator rulings 2026-12-21)', () => {
  it('reads 5 different machines a month per paid licence and 3 per machine slot at no charge', () => {
    expect(MONTHLY_MACHINES_PER_LICENSE).toBe(5);
    expect(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(3);
    expect(subscriptionIndex.MONTHLY_MACHINES_PER_LICENSE).toBe(MONTHLY_MACHINES_PER_LICENSE);
    expect(subscriptionIndex.MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(
      MONTHLY_MACHINES_PER_SLOT_NO_CHARGE
    );
  });

  it('pools the no-charge figure over the slots: Free 3, free Professional 9, provisional free Professional 3', () => {
    // A Free account and a provisional free Professional run one slot; free Professional runs its seeded slots.
    expect(PLAN_LIMIT_TABLE.FREE.defaultActivations * MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(3);
    const freeProSlots = PLAN_LIMIT_TABLE.PROFESSIONAL.freeEligibleActivations;
    expect(freeProSlots).not.toBeNull();
    expect((freeProSlots ?? 0) * MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(9);
    // Provisional free Professional runs one slot (private/account PROVISIONAL_MACHINES_AT_ONCE).
    const provisionalSlots = 1;
    expect(provisionalSlots * MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(3);
  });

  it('pools the paid figure over the licences at each range bound', () => {
    const pooled = (licences: number) => licences * MONTHLY_MACHINES_PER_LICENSE;
    expect(pooled(PLAN_LIMIT_TABLE.PROFESSIONAL.floatingLicences.min)).toBe(5);
    expect(pooled(PLAN_LIMIT_TABLE.PROFESSIONAL.floatingLicences.max ?? 0)).toBe(25);
    expect(pooled(PLAN_LIMIT_TABLE.BUSINESS.floatingLicences.max ?? 0)).toBe(195);
    expect(pooled(getDefaultActivations('ENTERPRISE'))).toBe(200);
  });

  it('keeps the no-charge figure under the paid one, so a paid licence never covers fewer (control)', () => {
    expect(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBeLessThan(MONTHLY_MACHINES_PER_LICENSE);
    expect(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).not.toBe(2);
  });
});

describe('getDefaultActivations', () => {
  it('seeds a new Business subscription with one activation', () => {
    expect(getDefaultActivations('BUSINESS')).toBe(1);
  });

  it('seeds each plan at the bottom of its floating-licence range', () => {
    expect(getDefaultActivations('FREE')).toBe(1);
    expect(getDefaultActivations('COMMUNITY')).toBe(1);
    expect(getDefaultActivations('PROFESSIONAL')).toBe(1);
    expect(getDefaultActivations('ENTERPRISE')).toBe(40);
  });

  it('resolves an unknown plan code as COMMUNITY (control)', () => {
    expect(getDefaultActivations('INVALID')).toBe(1);
    expect(getDefaultActivations('')).toBe(1);
    expect(getDefaultActivations('toString')).toBe(1);
  });

  it('is exported from the subscription index with the table', () => {
    expect(subscriptionIndex.getDefaultActivations).toBe(getDefaultActivations);
    expect(subscriptionIndex.PLAN_LIMIT_TABLE).toBe(PLAN_LIMIT_TABLE);
  });
});

describe('the stale per-plan machine constant is gone', () => {
  // Spelled in parts so this file does not match its own search.
  const STALE = new RegExp(`\\b(${'PLAN_MAX_' + 'MACHINES'}|${'getMax' + 'Machines'})\\b`);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '../../../../..');
  const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.wrangler', 'coverage']);
  // What a run of the machine tests leaves behind, by its place: a folder of that name elsewhere is source.
  const LEFTOVERS = new Set(
    ['reports', 'test-results'].map((name) => path.join(repoRoot, 'packages/e2e-tests', name))
  );

  function walk(dir: string, out: string[]): void {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => !(SKIP_DIRS.has(e.name) || e.name.startsWith('.')))
      .filter((e) => !LEFTOVERS.has(path.join(dir, e.name)));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) out.push(full);
    }
  }

  function offenders(roots: string[]): { scanned: number; hits: string[] } {
    const files: string[] = [];
    for (const root of roots) if (fs.existsSync(root)) walk(root, files);
    const hits = files.filter((f) => STALE.test(fs.readFileSync(f, 'utf8')));
    return { scanned: files.length, hits: hits.map((f) => path.relative(repoRoot, f)) };
  }

  it('finds no reference under packages or private/account/src', () => {
    const { scanned, hits } = offenders([
      path.join(repoRoot, 'packages'),
      path.join(repoRoot, 'private/account/src'),
    ]);
    // Control: the walk read the tree, so an empty hit list is a real answer, not a missed root.
    expect(scanned).toBeGreaterThan(100);
    expect(hits).toEqual([]);
    // It reads every source file: 1 s alone, over 5 s beside a full check run.
  }, 60_000);

  it('control: the search finds a planted reference', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-limit-plant-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'x.ts'),
        `export const n = ${'PLAN_MAX_' + 'MACHINES'}.PRO;\n`
      );
      const files: string[] = [];
      walk(dir, files);
      expect(files.filter((f) => STALE.test(fs.readFileSync(f, 'utf8')))).toHaveLength(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

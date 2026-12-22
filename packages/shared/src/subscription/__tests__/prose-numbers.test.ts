import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEGAL_DOCUMENTS } from '../../legal/index.js';
import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
} from '../constants.js';
import { LICENSE_RULE_VALUES } from '../license-rule-values.js';
import { byCodeUnit, normalizeDigits, numbers, numberValues } from '../prose-numbers.js';
import { RULE_NUMBER_WORDS } from '../rule-number-words.js';
import { LICENSING_RULES, type LicensingRule } from '../rule-registry.js';

const rule = (id: string): LicensingRule => {
  const found = LICENSING_RULES.find((r) => r.id === id);
  if (!found) throw new Error(`no rule ${id}`);
  return found;
};

describe('prose-numbers', () => {
  it('reads digits and drops thousands separators in every spelling', () => {
    expect(numbers('2,000 and 2.000 and 2 000 and 2\u00a0000 and 2\u202f000')).toEqual([
      '2000',
      '2000',
      '2000',
      '2000',
      '2000',
    ]);
    expect(numbers('99.5% uptime, 1 to 39 licenses')).toEqual(['1', '39', '99.5']);
  });

  it('reads Arabic-Indic, Extended Arabic-Indic and full-width digits as ASCII', () => {
    expect(normalizeDigits('خمس (٥) و۴۰ و４０')).toBe('خمس (5) و40 و40');
    expect(numbers('٢٬٠٠٠')).toEqual(['2000']);
    expect(numberValues('五(５)時間')).toEqual([5]);
  });

  it('keeps the sort the parity test compares with, and finds nothing in text without digits', () => {
    expect(numbers('40 then 5 then 13')).toEqual(['13', '40', '5']);
    expect(['b', 'a', 'c'].sort(byCodeUnit)).toEqual(['a', 'b', 'c']);
    expect(numbers('{{perLicense}} different machines')).toEqual([]);
  });

  it('reads a decimal comma as a value', () => {
    expect(numberValues('99,5 %')).toEqual([99.5]);
  });
});

describe('rule registry values', () => {
  it('derives each value from a constant or the generated sources, never zero or a fraction', () => {
    for (const rule of LICENSING_RULES) {
      expect(Number.isInteger(rule.value), rule.id).toBe(true);
      expect(rule.value, rule.id).toBeGreaterThan(0);
    }
    expect(LICENSE_RULE_VALUES.machineIdGraceDays).toBe(40);
    expect(LICENSE_RULE_VALUES.freeMachineIdGraceHours).toBe(72);
  });
});

describe('the monthly machine rule values (PLAN-licensing-monthly-machines.md LM1)', () => {
  it('5 different machines a month per licence', () => {
    const r = rule('monthly-machines-per-license');
    expect(MONTHLY_MACHINES_PER_LICENSE).toBe(5);
    expect(r.value).toBe(MONTHLY_MACHINES_PER_LICENSE);
    expect(r.unit).toBe('machines');
    expect(RULE_NUMBER_WORDS.en[r.value]).toContain('five');
  });

  it('3 per machine slot at no charge, pooled: Free 3, free Professional 9', () => {
    const r = rule('monthly-machines-per-slot-no-charge');
    expect(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(3);
    expect(r.value).toBe(MONTHLY_MACHINES_PER_SLOT_NO_CHARGE);
    expect(r.summary).toContain(`the Free plan ${MONTHLY_MACHINES_PER_SLOT_NO_CHARGE},`);
    expect(r.summary).toContain(
      `free Professional ${MONTHLY_MACHINES_PER_SLOT_NO_CHARGE * FREE_PROFESSIONAL_MACHINES_AT_ONCE} `
    );
    expect(r.override?.en.test('3 per slot, unless an Order Form states otherwise')).toBe(true);
    expect(RULE_NUMBER_WORDS.en[r.value]).toContain('three');
  });

  it('40 as the Enterprise ceiling where an Order Form states none', () => {
    const r = rule('enterprise-minimum');
    expect(ENTERPRISE_MIN_FLOATING_LICENCES).toBe(40);
    expect(r.value).toBe(ENTERPRISE_MIN_FLOATING_LICENCES);
    expect(r.topic.en.test('forty (40) where none is stated')).toBe(true);
    expect(r.topic.en.test('25 where none is stated')).toBe(false);
  });

  it('2027-01-17 as the enforcement date, the effective date of the Terms 2026-12-18', () => {
    const terms = LEGAL_DOCUMENTS['terms-of-service']?.versions.find(
      (v) => v.version === '2026-12-18'
    );
    expect(terms?.effective).toBe('2027-01-17');
    expect(rule('monthly-machines-per-license').summary).toContain('Terms version of 2026-12-18');
  });
});

describe('check-rule-registry control: a doc sentence saying "2 machines per slot" turns the gate red', () => {
  interface GateSources {
    docs: Record<string, Record<string, string>>;
  }
  interface Gate {
    REGISTRY: unknown;
    loadSources(): GateSources;
    runChecks(src: GateSources, reg: unknown): string[];
  }
  // A computed path, so the shared typecheck does not pull the repo script into this package's rootDir.
  const GATE = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../../scripts/gates/check-rule-registry.ts'
  );
  const FILE = 'subscription-licensing-slots.md';
  const RIGHT = `the figure is ${MONTHLY_MACHINES_PER_SLOT_NO_CHARGE} per machine slot: ${MONTHLY_MACHINES_PER_SLOT_NO_CHARGE} machines a month on the Free plan`;
  const STALE = 'the figure is 2 per machine slot: 2 machines a month on the Free plan';

  it('passes the real English page and fails the planted one, on the per-slot rule', async () => {
    const gate = (await import(/* @vite-ignore */ GATE)) as Gate;
    const registry = gate.REGISTRY;
    const real = gate.loadSources();
    const page = real.docs.en[FILE];
    expect(page).toContain(RIGHT);
    const where = `A monthly-machines-per-slot-no-charge docs/en/${FILE}`;
    const before = gate.runChecks(real, registry);
    expect(before.filter((f) => f.startsWith(where))).toEqual([]);

    const planted = structuredClone(real);
    // The plant replaces exactly one occurrence, so the needle must be there once.
    expect(page.split(RIGHT).length).toBe(2);
    planted.docs.en[FILE] = page.replace(RIGHT, STALE);
    const fresh = gate.runChecks(planted, registry).filter((f) => !before.includes(f));
    expect(fresh.some((f) => f.startsWith(where))).toBe(true);
  }, 60_000);
});

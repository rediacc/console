import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEGAL_DOCUMENTS } from '../../legal/index.js';
import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
  OVER_LIMIT_ALL_MACHINES_DAYS,
  REMOVED_MACHINE_RETURN_DAYS,
  REMOVED_MACHINE_UNDO_HOURS,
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

describe('the machine rule values (PLAN-license-machines.md LM13)', () => {
  it.each([
    ['machines-per-license', MACHINES_PER_LICENSE, 5, 'five'],
    ['new-machine-free-days', NEW_MACHINE_FREE_DAYS, 7, 'seven'],
    ['new-machines-at-once', NEW_MACHINES_AT_ONCE_MAX, 100, 'one hundred'],
    ['all-machines-wait-days', OVER_LIMIT_ALL_MACHINES_DAYS, 30, 'thirty'],
    ['removed-machine-return-days', REMOVED_MACHINE_RETURN_DAYS, 7, 'seven'],
    ['removed-machine-undo-hours', REMOVED_MACHINE_UNDO_HOURS, 24, 'twenty-four'],
  ])('%s is the constant, %i', (id, constant, value, word) => {
    expect([constant, rule(id).value]).toEqual([value, value]);
    expect(RULE_NUMBER_WORDS.en[value]).toContain(word);
  });

  it('the replaced rules are stated nowhere, and the Terms state the machine rule', () => {
    for (const id of [
      'slot-hold-hours',
      'monthly-machines-per-license',
      'monthly-machines-per-slot-no-charge',
      'renewal-after-paid-plan-ends-days',
    ]) {
      expect(rule(id).statements, id).toEqual([]);
    }
    for (const id of [
      'machines-per-license',
      'new-machine-free-days',
      'new-machines-at-once',
      'all-machines-wait-days',
      'removed-machine-return-days',
      'removed-machine-undo-hours',
      'enterprise-machines-not-agreed',
    ]) {
      expect(
        rule(id).statements.map((s) => s.surface),
        id
      ).toContain('terms');
    }
  });

  it('200 machines where an Order Form states no number: the smallest Enterprise', () => {
    const r = rule('enterprise-machines-not-agreed');
    expect(r.value).toBe(200);
    expect(RULE_NUMBER_WORDS.en[200]).toContain('two hundred');
    expect(r.topic.en.test('or two hundred (200) where none is stated')).toBe(true);
  });

  it('40 licenses as the smallest Enterprise, and the old ceiling is still found', () => {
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
  });
});

describe('check-rule-registry control: a doc sentence saying "up to 4 machines" turns the gate red', () => {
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
  const RIGHT = `A license covers up to ${MACHINES_PER_LICENSE} machines that run the customer's apps`;
  const STALE = "A license covers up to 4 machines that run the customer's apps";

  it('passes the real English page and fails the planted one, on the machine rule', async () => {
    const gate = (await import(/* @vite-ignore */ GATE)) as Gate;
    const registry = gate.REGISTRY;
    const real = gate.loadSources();
    const page = real.docs.en[FILE];
    expect(page).toContain(RIGHT);
    const where = `A machines-per-license docs/en/${FILE}`;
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

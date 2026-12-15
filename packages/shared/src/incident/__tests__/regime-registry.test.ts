import { describe, expect, it } from 'vitest';
import { clockState, incidentClocks } from '../clocks.js';
import { NIS2_REGIME } from '../regimes/nis2/regime.js';
import {
  DEFAULT_REGIME,
  getRegime,
  isRegimeStage,
  REGIMES,
  regimeContractProblems,
} from '../regimes/registry.js';
import type { RegimeDefinition } from '../regimes/types.js';

// Test-only fixture: a regime defined entirely inside this file.
const FIXTURE: RegimeDefinition = {
  ...NIS2_REGIME,
  id: 'fixture',
  name: 'Fixture',
  stages: [
    { id: 'first', labelKey: 'x.first', repeatable: false, anchor: { kind: 'awareness' } },
    {
      id: 'second',
      labelKey: 'x.second',
      repeatable: true,
      anchor: { kind: 'submission', stage: 'first' },
    },
  ],
  clocks: (i) => [
    { stage: 'first', strictDue: i.awareAt, anchor: 'awareness', state: 'pending' },
    { stage: 'second', strictDue: i.awareAt, anchor: 'first', state: 'not_started' },
  ],
  access: { addOn: 'regime-fixture' },
};

const AWARE = [
  '2026-01-31T10:00:00.000Z',
  '2026-02-28T23:59:59.999Z',
  '2024-02-29T00:00:00.000Z',
  '2026-12-31T12:30:00.000Z',
  '2026-03-30T08:15:00.000Z',
];
const OFFSETS_H = [0, 5, 30, 71];

function expectSameAsDirect(awareAt: string, offsetH: number, notified: boolean): void {
  const now = new Date(Date.parse(awareAt) + offsetH * 3_600_000);
  const notifiedAt = notified ? new Date(Date.parse(awareAt) + 20 * 3_600_000).toISOString() : null;
  const direct = incidentClocks({ awareAt, notifiedAt });
  const submissions = notifiedAt ? [{ stage: 'notification', submittedAt: notifiedAt }] : [];
  const got = NIS2_REGIME.clocks({ awareAt, now, submissions });
  expect(got.map((c) => [c.stage, c.strictDue])).toEqual([
    ['early-warning', direct.earlyWarningDue],
    ['notification', direct.notificationDue],
    ['final', direct.finalReportDue],
  ]);
  expect(got[0].state).toBe(clockState(direct.earlyWarningDue, now, false));
  expect(got[1].state).toBe(notified ? 'met' : clockState(direct.notificationDue, now, false));
  expect(got[2].anchor).toBe(notified ? 'notification' : 'notification_due');
}

describe('regime registry', () => {
  it('defaults to nis2 and rejects unknown ids', () => {
    expect(DEFAULT_REGIME).toBe('nis2');
    expect(getRegime('nis2')).toBe(NIS2_REGIME);
    expect(getRegime('nope')).toBeUndefined();
    expect(getRegime('__proto__')).toBeUndefined();
    expect(isRegimeStage('nis2', 'final')).toBe(true);
    expect(isRegimeStage('nis2', 'initial')).toBe(false);
  });

  it('NIS2 clocks equal incidentClocks and clockState for 20 inputs', () => {
    const cases = AWARE.flatMap((awareAt) => OFFSETS_H.map((off, k) => ({ awareAt, off, k })));
    expect(cases).toHaveLength(20);
    for (const c of cases) expectSameAsDirect(c.awareAt, c.off, c.k % 2 === 1);
  });

  it('every registered regime passes the contract', () => {
    for (const r of Object.values(REGIMES)) expect(regimeContractProblems(r)).toEqual([]);
  });

  it('a fixture regime passes the contract with no code outside this file', () => {
    expect(regimeContractProblems(FIXTURE)).toEqual([]);
  });

  it('an undated source fails the contract', () => {
    const bad = { ...FIXTURE, sources: [{ title: 't', url: 'u', retrievedAt: '' }] };
    expect(regimeContractProblems(bad).join()).toMatch(/undated/);
  });

  it('a stage with no clock, and a stage with two clocks, fail the contract', () => {
    const clocks = FIXTURE.clocks({ awareAt: '2026-01-31T10:00:00.000Z', now: new Date() });
    const missing = { ...FIXTURE, clocks: () => clocks.slice(0, 1) };
    expect(regimeContractProblems(missing).join()).toMatch(/no clock for stage second/);
    const doubled = { ...FIXTURE, clocks: () => [...clocks, clocks[0]] };
    expect(regimeContractProblems(doubled).join()).toMatch(/2 clocks for stage first/);
  });

  it('an unanchored stage fails the contract', () => {
    const bad = {
      ...FIXTURE,
      stages: [
        { id: 'a', labelKey: 'k', repeatable: false, anchor: { kind: 'submission', stage: 'zz' } },
      ],
    } as RegimeDefinition;
    expect(regimeContractProblems(bad).join()).toMatch(/unknown stage zz/);
  });
});

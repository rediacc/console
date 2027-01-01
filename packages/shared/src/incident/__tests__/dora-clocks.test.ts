import { describe, expect, it } from 'vitest';
import { doraClocks } from '../regimes/dora/clocks.js';
import { DORA_REGIME } from '../regimes/dora/regime.js';
import { getRegime, regimeContractProblems } from '../regimes/registry.js';
import type { RegimeClock, RegimeClockInput } from '../regimes/types.js';

const H = 3_600_000;
const DE = { memberState: 'DE' };

function at(base: string, hours: number): string {
  return new Date(Date.parse(base) + hours * H).toISOString();
}

function clocks(over: Partial<RegimeClockInput> & { awareAt: string }): RegimeClock[] {
  return doraClocks({ now: new Date('2026-06-01T00:00:00.000Z'), settings: DE, ...over });
}

function byStage(list: RegimeClock[], stage: string): RegimeClock {
  const c = list.find((x) => x.stage === stage);
  if (!c) throw new Error(`no clock ${stage}`);
  return c;
}

describe('DORA regime registration', () => {
  it('is registered, add-on gated and passes the contract', () => {
    expect(getRegime('dora')).toBe(DORA_REGIME);
    expect(DORA_REGIME.access).toEqual({ addOn: 'regime-dora' });
    expect(regimeContractProblems(DORA_REGIME)).toEqual([]);
    expect(DORA_REGIME.stages.map((s) => s.id)).toEqual([
      'initial',
      'intermediate',
      'final',
      'reclassification',
      'cyber_threat',
      'delay_notice',
    ]);
  });
});

describe('2025/301 Art. 5(1)(a) and 5(2): initial notification', () => {
  const aware = '2026-06-10T08:00:00.000Z';

  it('classified 1 hour after awareness: initial at plus 5 hours', () => {
    const c = byStage(clocks({ awareAt: aware, classifiedAt: at(aware, 1) }), 'initial');
    expect(c.strictDue).toBe(at(aware, 5));
    expect(c.anchor).toBe('classification');
  });

  it('classified 22 hours after awareness: capped at plus 24 hours', () => {
    const c = byStage(clocks({ awareAt: aware, classifiedAt: at(aware, 22) }), 'initial');
    expect(c.strictDue).toBe(at(aware, 24));
    expect(c.anchor).toBe('awareness');
  });

  it('classified 30 hours after awareness: 4 hours from classification', () => {
    const c = byStage(clocks({ awareAt: aware, classifiedAt: at(aware, 30) }), 'initial');
    expect(c.strictDue).toBe(at(aware, 34));
    expect(c.anchor).toBe('classification');
  });

  it('unclassified: capped at plus 24 hours and never overdue', () => {
    const c = byStage(clocks({ awareAt: aware, now: new Date(at(aware, 50)) }), 'initial');
    expect(c.strictDue).toBe(at(aware, 24));
    expect(c.state).toBe('pending');
  });

  it('is due_soon in the last hour and overdue after', () => {
    const classifiedAt = at(aware, 1);
    const soon = clocks({ awareAt: aware, classifiedAt, now: new Date(at(aware, 4.5)) });
    expect(byStage(soon, 'initial').state).toBe('due_soon');
    const early = clocks({ awareAt: aware, classifiedAt, now: new Date(at(aware, 3)) });
    expect(byStage(early, 'initial').state).toBe('pending');
    const late = clocks({ awareAt: aware, classifiedAt, now: new Date(at(aware, 6)) });
    expect(byStage(late, 'initial').state).toBe('overdue');
  });

  it('a submitted initial is met', () => {
    const submissions = [{ stage: 'initial', submittedAt: at(aware, 3) }];
    const c = byStage(
      clocks({ awareAt: aware, classifiedAt: at(aware, 1), submissions }),
      'initial'
    );
    expect(c.state).toBe('met');
  });
});

describe('2025/301 Art. 5(1)(b): intermediate report', () => {
  const aware = '2026-06-08T08:00:00.000Z';
  const initial = { stage: 'initial', submittedAt: '2026-06-09T08:00:00.000Z' };

  it('is due 72 hours after the initial submission', () => {
    const c = byStage(
      clocks({ awareAt: aware, classifiedAt: aware, submissions: [initial] }),
      'intermediate'
    );
    expect(c.strictDue).toBe('2026-06-12T08:00:00.000Z');
    expect(c.anchor).toBe('initial');
    expect(c.state).toBe('pending');
  });

  it('has not started before the initial is submitted', () => {
    const c = byStage(clocks({ awareAt: aware, classifiedAt: aware }), 'intermediate');
    expect(c.state).toBe('not_started');
    expect(c.anchor).toBe('initial_due');
  });

  it('recovery after the last intermediate gives update_due', () => {
    const subs = [initial, { stage: 'intermediate', submittedAt: '2026-06-11T08:00:00.000Z' }];
    const input = { awareAt: aware, classifiedAt: aware, submissions: subs };
    expect(byStage(clocks(input), 'intermediate').state).toBe('met');
    const rec = clocks({ ...input, recoveredAt: '2026-06-11T20:00:00.000Z' });
    expect(byStage(rec, 'intermediate').state).toBe('update_due');
    const before = clocks({ ...input, recoveredAt: '2026-06-11T07:00:00.000Z' });
    expect(byStage(before, 'intermediate').state).toBe('met');
  });
});

describe('2025/301 Art. 5(1)(c): final report', () => {
  it('is due one month after the latest intermediate, clamping the month end', () => {
    const subs = [
      { stage: 'initial', submittedAt: '2026-01-29T10:00:00.000Z' },
      { stage: 'intermediate', submittedAt: '2026-01-31T10:00:00.000Z' },
    ];
    const c = byStage(clocks({ awareAt: '2026-01-29T06:00:00.000Z', submissions: subs }), 'final');
    expect(c.strictDue).toBe('2026-02-28T10:00:00.000Z');
    expect(c.anchor).toBe('intermediate');
  });

  it('counts from the latest of several intermediates', () => {
    const subs = [
      { stage: 'initial', submittedAt: '2026-04-01T10:00:00.000Z' },
      { stage: 'intermediate', submittedAt: '2026-04-03T10:00:00.000Z' },
      { stage: 'intermediate', submittedAt: '2026-04-20T10:00:00.000Z' },
    ];
    const c = byStage(clocks({ awareAt: '2026-04-01T06:00:00.000Z', submissions: subs }), 'final');
    expect(c.strictDue).toBe('2026-05-20T10:00:00.000Z');
  });
});

describe('2025/301 Art. 5(4) to 5(6): weekend and holiday relief', () => {
  const RELIEF = { ...DE, weekendRelief: true };
  const relieved = (over: Parameters<typeof clocks>[0]) => clocks({ settings: RELIEF, ...over });
  // Saturday 2026-06-06 12:00 Berlin (10:00Z) is the initial strict due.
  const sat = { awareAt: '2026-06-06T05:00:00.000Z', classifiedAt: '2026-06-06T06:00:00.000Z' };

  it('Art. 5(5): only the strict due until the organization says that it may use the relief', () => {
    for (const settings of [undefined, {}, DE, { ...DE, strictDeadlines: false }]) {
      const now = new Date('2026-06-07T12:00:00.000Z');
      const c = byStage(doraClocks({ ...sat, now, settings }), 'initial');
      expect(c.relaxedDue).toBeUndefined();
      expect(c.state).toBe('overdue');
    }
  });

  it.each(['credit_institution', 'central_counterparty', 'trading_venue', 'nis2_entity'])(
    'Art. 5(5): never for the initial and intermediate report of a %s, whatever the organization says',
    (entityType) => {
      const submissions = [{ stage: 'initial', submittedAt: '2026-06-04T10:00:00.000Z' }];
      const list = clocks({ ...sat, submissions, settings: { ...RELIEF, entityType } });
      expect(byStage(list, 'initial').relaxedDue).toBeUndefined();
      expect(byStage(list, 'intermediate').strictDue).toBe('2026-06-07T10:00:00.000Z');
      expect(byStage(list, 'intermediate').relaxedDue).toBeUndefined();
    }
  );

  it('Art. 5(4): another financial entity that says so has the relief', () => {
    const settings = { ...RELIEF, entityType: 'financial_entity' };
    expect(byStage(clocks({ ...sat, settings }), 'initial').relaxedDue).toBe(
      '2026-06-08T10:00:00.000Z'
    );
  });

  it('an open incident loses the relief when the organization is barred later, and never gains it', () => {
    const due = (settings: object, orgSettings: object) =>
      byStage(
        clocks({ ...sat, settings: { ...settings }, orgSettings: { ...orgSettings } }),
        'initial'
      ).relaxedDue;
    expect(due(RELIEF, RELIEF)).toBe('2026-06-08T10:00:00.000Z');
    expect(due(RELIEF, DE)).toBe('2026-06-08T10:00:00.000Z');
    expect(due(RELIEF, { ...DE, weekendRelief: false })).toBeUndefined();
    expect(due(RELIEF, { ...DE, strictDeadlines: true })).toBeUndefined();
    expect(due(RELIEF, { ...RELIEF, entityType: 'credit_institution' })).toBeUndefined();
    expect(due(DE, RELIEF)).toBeUndefined();
  });

  it('Saturday due, relief allowed: Monday 12:00 local relaxed due beside the strict due', () => {
    const c = byStage(relieved(sat), 'initial');
    expect(c.strictDue).toBe('2026-06-06T10:00:00.000Z');
    expect(c.relaxedDue).toBe('2026-06-08T10:00:00.000Z');
    expect(c.relaxedRule).toContain('Art. 5(4)');
    expect(c.relaxedRule).toContain('DE');
  });

  it('Art. 5(6): a decision of the authority (strictDeadlines) takes the relief away', () => {
    const c = byStage(
      relieved({ ...sat, settings: { ...RELIEF, strictDeadlines: true } }),
      'initial'
    );
    expect(c.relaxedDue).toBeUndefined();
    expect(c.relaxedRule).toBeUndefined();
  });

  it('Art. 5(4): the final report has the relief of every entity, even when strict', () => {
    const subs = [
      { stage: 'initial', submittedAt: '2026-01-29T10:00:00.000Z' },
      { stage: 'intermediate', submittedAt: '2026-01-31T10:00:00.000Z' },
    ];
    const c = byStage(
      relieved({
        awareAt: '2026-01-29T06:00:00.000Z',
        submissions: subs,
        settings: { ...RELIEF, strictDeadlines: true },
      }),
      'final'
    );
    expect(c.strictDue).toBe('2026-02-28T10:00:00.000Z');
    expect(c.relaxedDue).toBe('2026-03-02T11:00:00.000Z');
  });

  it('intermediate on a Sunday relaxes to Monday when the relief is allowed', () => {
    const subs = [{ stage: 'initial', submittedAt: '2026-06-04T10:00:00.000Z' }];
    const c = byStage(
      relieved({ awareAt: '2026-06-04T05:00:00.000Z', submissions: subs }),
      'intermediate'
    );
    expect(c.strictDue).toBe('2026-06-07T10:00:00.000Z');
    expect(c.relaxedDue).toBe('2026-06-08T10:00:00.000Z');
  });

  it('a Friday holiday chain rolls over the weekend and the Easter Monday holiday', () => {
    // Good Friday 2026-04-03, Easter Monday 2026-04-06 in DE: next working day is Tuesday.
    const c = byStage(
      relieved({ awareAt: '2026-04-03T05:00:00.000Z', classifiedAt: '2026-04-03T06:00:00.000Z' }),
      'initial'
    );
    expect(c.strictDue).toBe('2026-04-03T10:00:00.000Z');
    expect(c.relaxedDue).toBe('2026-04-07T10:00:00.000Z');
  });

  it('a customer override date applies, adding and removing', () => {
    const base = { awareAt: '2026-04-03T05:00:00.000Z', classifiedAt: '2026-04-03T06:00:00.000Z' };
    const removed = relieved({
      ...base,
      settings: { ...RELIEF, holidayOverride: { remove: ['2026-04-06'] } },
    });
    expect(byStage(removed, 'initial').relaxedDue).toBe('2026-04-06T10:00:00.000Z');
    const added = relieved({
      ...base,
      settings: { ...RELIEF, holidayOverride: { add: ['2026-04-07'] } },
    });
    expect(byStage(added, 'initial').relaxedDue).toBe('2026-04-08T10:00:00.000Z');
  });

  it('a weekday that is not a holiday has no relaxed due', () => {
    const c = byStage(
      relieved({ awareAt: '2026-06-10T08:00:00.000Z', classifiedAt: '2026-06-10T09:00:00.000Z' }),
      'initial'
    );
    expect(c.relaxedDue).toBeUndefined();
  });

  it('DST: Monday noon is 11:00Z before and 10:00Z after the clock change', () => {
    const winter = byStage(
      relieved({ awareAt: '2026-03-14T08:00:00.000Z', classifiedAt: '2026-03-14T09:00:00.000Z' }),
      'initial'
    );
    expect(winter.strictDue).toBe('2026-03-14T13:00:00.000Z');
    expect(winter.relaxedDue).toBe('2026-03-16T11:00:00.000Z');
    // Saturday 2026-03-28 in CET, Monday 2026-03-30 in CEST (change on Sunday 03-29).
    const change = byStage(
      relieved({ awareAt: '2026-03-28T08:00:00.000Z', classifiedAt: '2026-03-28T09:00:00.000Z' }),
      'initial'
    );
    expect(change.relaxedDue).toBe('2026-03-30T10:00:00.000Z');
  });

  it('the weekend is judged on the local date, not the UTC date', () => {
    // 2026-06-05 22:30Z is Saturday 00:30 in Berlin.
    const c = byStage(
      relieved({ awareAt: '2026-06-05T19:00:00.000Z', classifiedAt: '2026-06-05T18:30:00.000Z' }),
      'initial'
    );
    expect(c.strictDue).toBe('2026-06-05T22:30:00.000Z');
    expect(c.relaxedDue).toBe('2026-06-08T10:00:00.000Z');
  });

  it('state follows the relaxed due when one applies', () => {
    const now = new Date('2026-06-07T12:00:00.000Z');
    expect(byStage(relieved({ ...sat, now }), 'initial').state).toBe('pending');
    expect(
      byStage(relieved({ ...sat, now, settings: { ...RELIEF, strictDeadlines: true } }), 'initial')
        .state
    ).toBe('overdue');
  });

  it('a year without calendar data falls back to weekends only and says so', () => {
    const c = byStage(
      relieved({ awareAt: '2031-06-07T05:00:00.000Z', classifiedAt: '2031-06-07T06:00:00.000Z' }),
      'initial'
    );
    expect(c.relaxedRule).toContain('weekends only');
  });

  it('no member state: weekends in UTC', () => {
    const c = byStage(
      doraClocks({
        ...sat,
        now: new Date('2026-06-01T00:00:00.000Z'),
        settings: { weekendRelief: true },
      }),
      'initial'
    );
    expect(c.relaxedDue).toBe('2026-06-08T12:00:00.000Z');
  });
});

describe('ordering and determinism', () => {
  const i = { awareAt: '2026-06-06T05:00:00.000Z', classifiedAt: '2026-06-06T06:00:00.000Z' };

  it('lists the strict due before the relaxed one and the stages in order', () => {
    const list = clocks({ ...i, settings: { ...DE, weekendRelief: true } });
    expect(list.map((c) => c.stage)).toEqual(['initial', 'intermediate', 'final']);
    const keys = Object.keys(byStage(list, 'initial'));
    expect(keys.indexOf('strictDue')).toBeLessThan(keys.indexOf('relaxedDue'));
  });

  it('is deterministic', () => {
    expect(JSON.stringify(clocks(i))).toBe(JSON.stringify(clocks(i)));
  });

  it('refuses an unknown member state', () => {
    expect(() => clocks({ ...i, settings: { memberState: 'XX' } })).toThrow();
  });
});

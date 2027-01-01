import { describe, expect, it } from 'vitest';
import {
  assess,
  DORA_ROOT_CAUSES,
  type DoraAssessmentInputs,
  doraAssessmentInputs,
  type RecurringCandidate,
  recurringNonMajor,
} from '../regimes/dora/assessment.js';
import { DORA_REGIME } from '../regimes/dora/regime.js';
import { ANNEX_I_FIELDS } from '../regimes/dora/report.js';

const fact = (met: boolean, source: 'customer' | 'inferred' = 'customer') => ({ met, source });

function inputs(over: Record<string, unknown> = {}): DoraAssessmentInputs {
  return doraAssessmentInputs.parse(over);
}

describe('doraAssessmentInputs', () => {
  it('accepts an empty input and rejects an unknown source', () => {
    expect(doraAssessmentInputs.safeParse({}).success).toBe(true);
    expect(
      doraAssessmentInputs.safeParse({ art9_1_clients: { met: true, source: 'guess' } }).success
    ).toBe(false);
  });

  it('refuses a misspelt criterion instead of dropping it', () => {
    expect(doraAssessmentInputs.safeParse({ art9_1_client: fact(true) }).success).toBe(false);
  });

  it('takes the root causes of field 4.1, which meet no threshold', () => {
    expect(ANNEX_I_FIELDS.find((f) => f.number === '4.1')?.choices).toEqual([...DORA_ROOT_CAUSES]);
    const result = assess(inputs({ root_causes: ['human error'] }));
    expect(result.thresholdsMet).toEqual([]);
    expect(result.missing).toHaveLength(8);
  });

  it('is the assessment the DORA regime registers', () => {
    const answers = { art6_critical_services: fact(true), art9_5b_malicious_access: fact(true) };
    expect(DORA_REGIME.assessment?.inputs.safeParse(answers).success).toBe(true);
    expect(DORA_REGIME.assessment?.assess(answers)).toMatchObject({ art8_1: { meets: true } });
  });

  it('keeps an evidence link on a fact', () => {
    const parsed = inputs({
      art6_critical_services: { met: true, source: 'inferred', evidence: 'finding:42' },
    });
    expect(parsed.art6_critical_services?.evidence).toBe('finding:42');
  });
});

describe('assess Art. 8(1)', () => {
  it('Art. 6(c) plus 9(5)(b) meets Art. 8(1)', () => {
    const r = assess(
      inputs({
        art6_critical_services: fact(true, 'inferred'),
        art9_5b_malicious_access: fact(true, 'inferred'),
      })
    );
    expect(r.art8_1.meets).toBe(true);
    expect(r.art8_1.reason).toBe('malicious_access');
  });

  it('one Art. 9 threshold without 9(5)(b) does not meet it', () => {
    const r = assess(inputs({ art6_critical_services: fact(true), art9_1_clients: fact(true) }));
    expect(r.thresholdsMet).toEqual(['art9_1_clients']);
    expect(r.art8_1.meets).toBe(false);
  });

  it('two Art. 9 thresholds meet it', () => {
    const r = assess(
      inputs({
        art6_critical_services: fact(true),
        art9_1_clients: fact(true),
        art9_3_duration: fact(true),
      })
    );
    expect(r.thresholdsMet).toEqual(['art9_1_clients', 'art9_3_duration']);
    expect(r.art8_1.meets).toBe(true);
    expect(r.art8_1.reason).toBe('two_thresholds');
  });

  it('thresholds without critical services never meet it', () => {
    const r = assess(
      inputs({
        art9_1_clients: fact(true),
        art9_3_duration: fact(true),
        art9_5b_malicious_access: fact(true),
      })
    );
    expect(r.art8_1.meets).toBe(false);
  });

  it('lists unanswered criteria as missing and counts only met facts', () => {
    const r = assess(inputs({ art6_critical_services: fact(true), art9_1_clients: fact(false) }));
    expect(r.thresholdsMet).toEqual([]);
    expect(r.missing).toContain('art9_3_duration');
    expect(r.missing).not.toContain('art9_1_clients');
  });

  it('never returns a decision', () => {
    const r = assess(
      inputs({ art6_critical_services: fact(true), art9_5b_malicious_access: fact(true) })
    ) as unknown as Record<string, unknown>;
    expect('decision' in r).toBe(false);
    expect('decided_at' in r).toBe(false);
    expect('decidedAt' in r).toBe(false);
  });
});

describe('recurringNonMajor Art. 8(2)', () => {
  const now = '2026-12-01T00:00:00Z';
  const row = (
    id: string,
    cause: string | undefined,
    at: string,
    major = false
  ): RecurringCandidate => ({ id, rootCause: cause, occurredAt: at, major });

  it('lists three non-major incidents with one root cause in 6 months', () => {
    const groups = recurringNonMajor(
      [
        row('a', 'misconfiguration', '2026-07-01T00:00:00Z'),
        row('b', 'misconfiguration', '2026-09-01T00:00:00Z'),
        row('c', 'misconfiguration', '2026-11-20T00:00:00Z'),
        row('d', 'hardware', '2026-10-01T00:00:00Z'),
      ],
      now
    );
    expect(groups).toEqual([{ rootCause: 'misconfiguration', incidentIds: ['a', 'b', 'c'] }]);
  });

  it('counts six whole months back from the last day of a longer month', () => {
    const at = (until: string, first: string) =>
      recurringNonMajor(
        [row('a', 'x', first), row('b', 'x', '2026-08-01T00:00:00Z'), row('c', 'x', until)],
        until
      ).length;
    expect(at('2026-08-31T23:59:59.999Z', '2026-03-01T00:00:00Z')).toBe(1);
    expect(at('2026-12-31T23:59:59.999Z', '2026-06-30T23:59:59.999Z')).toBe(1);
    expect(at('2026-12-31T23:59:59.999Z', '2026-06-30T12:00:00Z')).toBe(0);
  });

  it('ignores two, major, no-cause and out-of-window incidents', () => {
    expect(
      recurringNonMajor(
        [
          row('a', 'x', '2026-09-01T00:00:00Z'),
          row('b', 'x', '2026-10-01T00:00:00Z'),
          row('c', 'x', '2026-11-01T00:00:00Z', true),
          row('d', undefined, '2026-11-02T00:00:00Z'),
          row('e', undefined, '2026-11-03T00:00:00Z'),
          row('f', undefined, '2026-11-04T00:00:00Z'),
          row('g', 'x', '2026-05-30T00:00:00Z'),
        ],
        now
      )
    ).toEqual([]);
  });
});

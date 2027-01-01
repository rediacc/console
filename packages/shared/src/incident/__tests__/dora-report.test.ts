import { describe, expect, it } from 'vitest';
import annexI from '../regimes/dora/annex-i.json' with { type: 'json' };
import annexIII from '../regimes/dora/annex-iii.json' with { type: 'json' };
import { DORA_REGIME } from '../regimes/dora/regime.js';
import {
  ANNEX_I_FIELDS,
  ANNEX_III_FIELDS,
  DORA_MANUAL_CONDITION_FIELDS,
  DORA_REPORT_STAGES,
  type DoraFact,
  type DoraFields,
  requiredDoraFields,
  validateDoraReport,
  validateDoraThreatNotice,
} from '../regimes/dora/report.js';

type Field = { number: string; type: string; choices?: string[] };

function sampleValue(f: Field): unknown {
  switch (f.type) {
    case 'choice':
      return f.choices?.[0];
    case 'multichoice':
      return [f.choices?.[0]];
    case 'countries':
      return ['DE'];
    case 'currency':
      return 'EUR';
    case 'lei':
      return '5493001KJTIIGC8Y1R12';
    case 'boolean':
      return true;
    case 'datetime':
      return '2026-12-01T10:00:00Z';
    case 'duration':
      return '00:04:30';
    case 'integer':
      return 12;
    case 'percentage':
      return 2.4;
    case 'money':
      return 1500;
    default:
      return 'text';
  }
}

const customer = (value: unknown): DoraFact => ({ basis: 'customer', value }) as DoraFact;

function complete(fields: readonly Field[]): DoraFields {
  const out: DoraFields = {};
  for (const f of fields) out[f.number] = customer(sampleValue(f));
  return out;
}
const fullI = () => complete(ANNEX_I_FIELDS as readonly Field[]);

describe('DORA Annex I and III data', () => {
  it('holds 76 Annex I and 20 Annex III fields in template order', () => {
    expect(ANNEX_I_FIELDS).toHaveLength(76);
    expect(ANNEX_III_FIELDS).toHaveLength(20);
    const sections = ANNEX_I_FIELDS.reduce<Record<string, number>>((acc, f) => {
      const s = f.number.split('.')[0] as string;
      acc[s] = (acc[s] ?? 0) + 1;
      return acc;
    }, {});
    expect(sections).toEqual({ '1': 15, '2': 10, '3': 35, '4': 16 });
    expect(ANNEX_III_FIELDS.map((f) => f.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i + 1))
    );
  });

  it('carries the ELI URL and retrieval date, and verbatim Annex II choices', () => {
    for (const d of [annexI, annexIII]) {
      expect(d.source.eli).toBe(
        DORA_REGIME.sources.find((src) => src.title.includes('2025/302'))?.url
      );
      expect(d.source.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const byNumber = Object.fromEntries(ANNEX_I_FIELDS.map((f) => [f.number, f]));
    expect(byNumber['1.1']?.choices).toEqual([
      'initial notification',
      'intermediate report',
      'final report',
      'major incident reclassified as non-major',
    ]);
    expect(byNumber['1.4']?.choices).toHaveLength(23);
    expect(byNumber['2.5']?.choices).toHaveLength(7);
    expect(byNumber['3.23']?.choices).toContain('Cybersecurity-related');
    expect(byNumber['3.25']?.choices).toHaveLength(10);
    expect(byNumber['4.2']?.choices).toHaveLength(28);
  });

  it('marks every conditional field as evaluable or manual', () => {
    const manual = new Set(DORA_MANUAL_CONDITION_FIELDS);
    const conditional = ANNEX_I_FIELDS.filter(
      (f) => f.required.intermediate === 'conditional' || f.required.final === 'conditional'
    ).map((f) => f.number);
    expect(conditional.length).toBeGreaterThan(20);
    for (const n of manual) expect(conditional.concat(['1.5', '1.6'])).toContain(n);
  });
});

describe('validateDoraReport', () => {
  it('accepts a complete report at every stage', () => {
    for (const stage of DORA_REPORT_STAGES) {
      const fields = fullI();
      if (stage === 'reclassification') {
        fields['1.1'] = customer('major incident reclassified as non-major');
      }
      const r = validateDoraReport({ stage, fields }, { nis2Scope: true });
      expect(r.problems, stage).toEqual([]);
      expect(r.ok).toBe(true);
    }
  });

  it('fails an initial without 2.3', () => {
    const fields = fullI();
    delete fields['2.3'];
    const r = validateDoraReport({ stage: 'initial', fields });
    expect(r.ok).toBe(false);
    expect(r.problems).toContainEqual(
      expect.objectContaining({ field: '2.3', code: 'missing_required' })
    );
  });

  it('asks only for the initial columns at the initial stage', () => {
    const fields: DoraFields = {};
    for (const f of ANNEX_I_FIELDS) {
      if (f.required.initial === 'yes') fields[f.number] = customer(sampleValue(f as Field));
    }
    expect(validateDoraReport({ stage: 'initial', fields }).ok).toBe(true);
    expect(validateDoraReport({ stage: 'intermediate', fields }).ok).toBe(false);
  });

  it('requires 3.25 only with cybersecurity-related in 3.23', () => {
    const base = fullI();
    base['3.23'] = customer(['Process failure']);
    for (const n of ['3.24', '3.25', '3.26', '3.35']) delete base[n];
    expect(
      validateDoraReport({ stage: 'intermediate', fields: base }, { nis2Scope: true }).ok
    ).toBe(true);

    const cyber = { ...base, '3.23': customer(['Cybersecurity-related']) };
    const r = validateDoraReport({ stage: 'intermediate', fields: cyber }, { nis2Scope: true });
    expect(r.problems.map((p) => p.field).sort((a, b) => a.localeCompare(b))).toEqual([
      '3.25',
      '3.35',
    ]);
  });

  it('requires 3.35 only for entities in NIS2 scope', () => {
    const fields = fullI();
    delete fields['3.35'];
    expect(validateDoraReport({ stage: 'intermediate', fields }, { nis2Scope: false }).ok).toBe(
      true
    );
    const r = validateDoraReport({ stage: 'intermediate', fields }, { nis2Scope: true });
    expect(r.problems).toEqual([
      expect.objectContaining({ field: '3.35', code: 'missing_required' }),
    ]);
  });

  it('accepts not-yet-known for an intermediate and refuses it for a final', () => {
    const fields = fullI();
    fields['3.4'] = { basis: 'customer', value: 'not_yet_known', estimate: true };
    expect(validateDoraReport({ stage: 'intermediate', fields }, { nis2Scope: true }).ok).toBe(
      true
    );
    const f = validateDoraReport({ stage: 'final', fields }, { nis2Scope: true });
    expect(f.problems).toContainEqual(
      expect.objectContaining({ field: '3.4', code: 'not_yet_known_refused' })
    );
    const noFlag = { ...fields, '3.4': { basis: 'customer', value: 'not_yet_known' } as DoraFact };
    expect(validateDoraReport({ stage: 'intermediate', fields: noFlag }).ok).toBe(false);
  });

  it('fails a choice outside Annex II and a wrong type', () => {
    const fields = fullI();
    fields['2.7'] = customer('a rumour');
    fields['3.23'] = customer(['Cybersecurity-related', 'Cosmic ray']);
    fields['2.2'] = customer('yesterday');
    fields['3.5'] = customer(2.45);
    fields['3.15'] = customer('1 day');
    const r = validateDoraReport({ stage: 'intermediate', fields }, { nis2Scope: true });
    const bad = r.problems.map((p) => `${p.field}:${p.code}`).sort((a, b) => a.localeCompare(b));
    expect(bad).toEqual([
      '2.2:bad_type',
      '2.7:bad_choice',
      '3.15:bad_type',
      '3.23:bad_choice',
      '3.5:bad_type',
    ]);
  });

  it('fails an unknown field and a malformed fact', () => {
    const fields = {
      ...fullI(),
      '9.9': customer('x'),
      '1.2': { basis: 'guess', value: 'x' } as never,
    };
    const r = validateDoraReport({ stage: 'initial', fields });
    expect(r.problems).toContainEqual(
      expect.objectContaining({ field: '9.9', code: 'unknown_field' })
    );
    expect(r.problems).toContainEqual(expect.objectContaining({ field: '1.2', code: 'bad_fact' }));
  });

  it('requires an inferred fact to say how sure and why', () => {
    const fields = fullI();
    fields['2.7'] = { basis: 'inferred', value: 'monitoring systems' } as never;
    expect(validateDoraReport({ stage: 'initial', fields }).ok).toBe(false);
    fields['2.7'] = {
      basis: 'inferred',
      confidence: 'medium',
      reason: 'detector notice preceded declare',
      value: 'monitoring systems',
    };
    expect(validateDoraReport({ stage: 'initial', fields }).ok).toBe(true);
  });

  it('requires 2.10 and 1.1 for a reclassification', () => {
    const fields = fullI();
    delete fields['2.10'];
    expect(validateDoraReport({ stage: 'initial', fields }).ok).toBe(true);
    const r = validateDoraReport({ stage: 'reclassification', fields });
    expect(r.problems).toContainEqual(
      expect.objectContaining({ field: '2.10', code: 'missing_required' })
    );
    expect(r.problems).toContainEqual(
      expect.objectContaining({ field: '1.1', code: 'bad_choice' })
    );
  });

  it('requires 4.4 only when a root cause says other', () => {
    const fields = fullI();
    delete fields['4.4'];
    expect(validateDoraReport({ stage: 'final', fields }, { nis2Scope: true }).ok).toBe(true);
    fields['4.2'] = customer(['system failure: other (please specify)']);
    const r = validateDoraReport({ stage: 'final', fields }, { nis2Scope: true });
    expect(r.problems).toEqual([
      expect.objectContaining({ field: '4.4', code: 'missing_required' }),
    ]);
  });
});

describe('validateDoraThreatNotice (Annex III)', () => {
  it('accepts the mandatory fields and fails without 12', () => {
    const fields: DoraFields = {};
    for (const f of ANNEX_III_FIELDS) {
      if (f.required === 'yes') fields[f.number] = customer(sampleValue(f as Field));
    }
    expect(validateDoraThreatNotice(fields).ok).toBe(true);
    delete fields['12'];
    expect(validateDoraThreatNotice(fields).problems).toEqual([
      expect.objectContaining({ field: '12', code: 'missing_required' }),
    ]);
  });

  it('refuses not-yet-known and a status outside the list', () => {
    const fields: DoraFields = {};
    for (const f of ANNEX_III_FIELDS) {
      if (f.required === 'yes') fields[f.number] = customer(sampleValue(f as Field));
    }
    fields['16'] = customer('dormant');
    fields['13'] = { basis: 'customer', value: 'not_yet_known', estimate: true };
    const r = validateDoraThreatNotice(fields);
    expect(
      r.problems.map((p) => `${p.field}:${p.code}`).sort((a, b) => a.localeCompare(b))
    ).toEqual(['13:not_yet_known_refused', '16:bad_choice']);
  });
});

describe('requiredDoraFields', () => {
  it('names the fields a stage asks for, following the answers already given', () => {
    const initial = requiredDoraFields({ stage: 'initial', fields: {} });
    expect(initial).toContain('2.4');
    expect(initial).not.toContain('2.6');
    expect(initial).not.toContain('3.2');
    const spread = { '2.5': customer(['geographical spread']) };
    expect(requiredDoraFields({ stage: 'initial', fields: spread })).toContain('2.6');
    expect(requiredDoraFields({ stage: 'reclassification', fields: {} })).toContain('2.10');
    const cyber = { '3.23': customer(['Cybersecurity-related']) };
    const intermediate = { stage: 'intermediate', fields: cyber } as const;
    expect(requiredDoraFields(intermediate)).toContain('3.25');
    expect(requiredDoraFields(intermediate)).not.toContain('3.35');
    expect(requiredDoraFields(intermediate, { nis2Scope: true })).toContain('3.35');
  });

  it('agrees with the validation of an empty report', () => {
    for (const stage of DORA_REPORT_STAGES) {
      const missing = validateDoraReport({ stage, fields: {} }).problems.filter(
        (p) => p.code === 'missing_required'
      );
      expect(missing.map((p) => p.field)).toEqual(requiredDoraFields({ stage, fields: {} }));
    }
  });
});

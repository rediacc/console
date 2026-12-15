import { describe, expect, it } from 'vitest';
import annexI from '../regimes/dora/annex-i.json' with { type: 'json' };
import doraRaw from '../regimes/dora/field-map.json' with { type: 'json' };
import nis2Raw from '../regimes/nis2/field-map.json' with { type: 'json' };
import { IncidentReportSchema } from '../report.js';
import {
  DORA_FIELD_MAP,
  NIS2_FIELD_MAP,
  parseDoraFieldMap,
  parseNis2FieldMap,
  parseReportFieldMap,
  REPORT_FIELD_MAP,
  REPORT_FIELD_PATHS,
  regimeFieldMap,
  regimeMapping,
} from '../report-field-map.js';
import rawData from '../report-field-map.json' with { type: 'json' };

type Raw = { regimes: Record<string, unknown>[]; fields: Record<string, Record<string, unknown>> };

function clone(): Raw {
  return JSON.parse(JSON.stringify(REPORT_FIELD_MAP));
}

const NESTED: readonly string[] = ['header', 'dataImpact'] as const;

function innerKeys(schema: unknown): string[] {
  return Object.keys((schema as { shape: Record<string, unknown> }).shape);
}

/** Leaf paths of the final stage, which holds every field; header and dataImpact are expanded. */
function modelPaths(): string[] {
  const final = IncidentReportSchema.options.find((o) => o.shape.stage.value === 'final');
  if (!final) throw new Error('no final stage');
  return Object.entries(final.shape)
    .filter(([key]) => key !== 'stage')
    .flatMap(([key, schema]) =>
      NESTED.includes(key) ? innerKeys(schema).map((k) => `${key}.${k}`) : [key]
    );
}

const byText = (a: string, b: string) => a.localeCompare(b);

describe('report field map', () => {
  it('lists exactly the fields of the report model', () => {
    expect([...REPORT_FIELD_PATHS].sort(byText)).toEqual(modelPaths().sort(byText));
  });

  it('maps every report field for every regime in the raw file, not only in the parsed map', () => {
    const raw = rawData as Raw;
    for (const path of REPORT_FIELD_PATHS) {
      for (const regime of raw.regimes) {
        expect(raw.fields[path]?.[regime.id as string], `${path} / ${regime.id}`).toBeDefined();
      }
    }
  });

  it('looks a mapping up by field and regime, and answers undefined for a regime it lacks', () => {
    expect(regimeMapping('timeline', 'nis2')).toEqual(REPORT_FIELD_MAP.fields.timeline.nis2);
    expect(regimeMapping('timeline', 'no-such-regime')).toBeUndefined();
  });

  it('refuses a map that leaves one regime out of one field', () => {
    const map = clone();
    delete map.fields.timeline['gdpr-33'];
    expect(() => parseReportFieldMap(map)).toThrow(/timeline has no entry for regime gdpr-33/);
  });

  it('refuses a map that names a regime it does not declare', () => {
    const map = clone();
    map.fields.timeline.unknown = { notApplicable: 'x' };
    expect(() => parseReportFieldMap(map)).toThrow(/timeline names unknown regime unknown/);
  });

  it('gives every regime a URL and a retrieval date', () => {
    for (const regime of REPORT_FIELD_MAP.regimes) {
      expect(regime.url).toMatch(/^https:\/\//);
      expect(regime.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('refuses a map missing a control field', () => {
    const map = clone();
    delete map.fields['header.awareAt'];
    expect(() => parseReportFieldMap(map)).toThrow(/header\.awareAt is not mapped/);
  });

  it('refuses a regime row without a URL or date', () => {
    const noUrl = clone();
    noUrl.regimes[0].url = 'nope';
    expect(() => parseReportFieldMap(noUrl)).toThrow();
    const noDate = clone();
    delete noDate.regimes[0].retrievedAt;
    expect(() => parseReportFieldMap(noDate)).toThrow();
  });

  it('refuses a not-applicable entry without a reason', () => {
    const map = clone();
    map.fields.timeline.nis2 = { notApplicable: '' };
    expect(() => parseReportFieldMap(map)).toThrow();
  });

  it('has no column for the DORA templates regulation, which has its own regime map', () => {
    const wrongId = ['ir', '2025', '302'].join('-');
    expect(REPORT_FIELD_MAP.regimes.map((r) => r.id)).toEqual(['nis2', 'gdpr-33']);
    for (const row of Object.values(REPORT_FIELD_MAP.fields)) expect(row[wrongId]).toBeUndefined();
  });

  it('points the NIS2 report at the DORA report set', () => {
    expect(REPORT_FIELD_MAP.pointers.map((p) => p.regime)).toEqual(['dora']);
    expect(REPORT_FIELD_MAP.pointers[0].note).toMatch(/2022\/2554/);
    expect(REPORT_FIELD_MAP.pointers[0].note).toMatch(/Annex I/);
  });

  it('never describes the 2025/302 regulation as a notification template, in any map', () => {
    const text = JSON.stringify([REPORT_FIELD_MAP, NIS2_FIELD_MAP, DORA_FIELD_MAP]);
    expect(text).not.toMatch(new RegExp(['notification', 'format'].join(' '), 'i'));
    expect(text).not.toContain(['ir', '2025', '302'].join('-'));
  });
});

describe('per-regime field maps', () => {
  it('keeps the NIS2 map equal to the NIS2 column of the report map', () => {
    for (const path of REPORT_FIELD_PATHS) {
      expect(NIS2_FIELD_MAP.fields[path], path).toEqual(REPORT_FIELD_MAP.fields[path].nis2);
    }
  });

  it('looks each regime map up by id', () => {
    expect(regimeFieldMap('nis2')).toBe(NIS2_FIELD_MAP);
    expect(regimeFieldMap('dora')).toBe(DORA_FIELD_MAP);
    expect(regimeFieldMap('nope')).toBeUndefined();
  });

  it('refuses a NIS2 map that leaves a report field unmapped', () => {
    const map = JSON.parse(JSON.stringify(nis2Raw));
    delete map.fields.timeline;
    expect(() => parseNis2FieldMap(map)).toThrow(/timeline is not mapped/);
  });

  const mapped = () => Object.entries(DORA_FIELD_MAP.fields);

  it('keys every DORA entry by an Annex I number or marks it not applicable', () => {
    expect(mapped().length).toBeGreaterThan(15);
    for (const [path, entry] of mapped()) {
      if ('notApplicable' in entry) continue;
      expect(entry.ref, path).toMatch(/^\d\.\d{1,2}$/);
    }
  });

  it('targets only fields that exist in Annex I, with the Annex label', () => {
    const labels = new Map(annexI.fields.map((f) => [f.number, f.label]));
    for (const [path, entry] of mapped()) {
      if ('notApplicable' in entry) continue;
      expect(labels.get(entry.ref), `${path} -> ${entry.ref}`).toBe(entry.label);
    }
  });

  it('maps the D9 fields and nothing under entity input', () => {
    const refs = new Set(mapped().flatMap(([, e]) => ('ref' in e ? [e.ref] : [])));
    for (const n of ['2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.15', '3.35', '4.1', '4.8']) {
      expect(refs.has(n), n).toBe(true);
    }
    for (const n of ['1.1', '2.5', '3.4', '4.2', '4.16']) expect(refs.has(n), n).toBe(false);
  });

  it('maps no DORA entry to an early-warning stage', () => {
    for (const [path, entry] of mapped()) {
      expect(JSON.stringify(entry), path).not.toMatch(/early[ -]warning/i);
      expect(path).not.toMatch(/early[ -]warning/i);
    }
  });

  it('refuses a DORA entry with a malformed or unknown number', () => {
    const bad = JSON.parse(JSON.stringify(doraRaw));
    bad.fields['incident.reference'].ref = 'notification header';
    expect(() => parseDoraFieldMap(bad)).toThrow();
    const unknown = JSON.parse(JSON.stringify(doraRaw));
    unknown.fields['incident.reference'] = { ...unknown.fields['incident.reference'], ref: '9.9' };
    expect(() => parseDoraFieldMap(unknown)).toThrow(/9\.9/);
  });
});

/**
 * The regulatory field map (D7 of PLAN-forensics-reports): for every report field, where
 * each regime asks for it, or why the regime does not. The data lives in
 * `report-field-map.json`, one file to update when a template is revised; this loader
 * checks that file against the report model so a report field cannot go unmapped.
 */
import { z } from 'zod';
import annexI from './regimes/dora/annex-i.json' with { type: 'json' };
import doraData from './regimes/dora/field-map.json' with { type: 'json' };
import nis2Data from './regimes/nis2/field-map.json' with { type: 'json' };
import data from './report-field-map.json' with { type: 'json' };

/** Every leaf of the report model, as a dotted path. */
export const REPORT_FIELD_PATHS = [
  'header.incidentId',
  'header.orgId',
  'header.generatedAt',
  'header.awareAt',
  'header.windowFrom',
  'header.windowTo',
  'header.contactPoint',
  'header.disclaimers',
  'timeline',
  'iocs',
  'suspectedMalicious',
  'crossBorderImpact',
  'assessment',
  'dataImpact.categories',
  'dataImpact.memberStates',
  'techniques',
  'rootCause',
  'mitigation',
] as const;
export type ReportFieldPath = (typeof REPORT_FIELD_PATHS)[number];

const RegimeSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.url().startsWith('https://'),
  retrievedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a YYYY-MM-DD retrieval date'),
});

const MappingSchema = z.union([
  z.strictObject({ ref: z.string().min(1), label: z.string().min(1) }),
  z.strictObject({ notApplicable: z.string().min(1) }),
]);

type Issue = (message: string) => void;

/** One report field's row: every regime present, and no regime the map does not declare. */
function checkRow(path: string, row: Record<string, unknown>, regimeIds: string[], issue: Issue) {
  for (const id of regimeIds) {
    if (!row[id]) issue(`${path} has no entry for regime ${id}`);
  }
  for (const id of Object.keys(row)) {
    if (!regimeIds.includes(id)) issue(`${path} names unknown regime ${id}`);
  }
}

/** Every report field mapped, and no row for a path outside the report model. */
function checkFields(
  fields: Record<string, Record<string, unknown>>,
  regimeIds: string[],
  issue: Issue
) {
  for (const path of REPORT_FIELD_PATHS) {
    const row = fields[path];
    if (row) checkRow(path, row, regimeIds, issue);
    else issue(`report field ${path} is not mapped`);
  }
  const known: readonly string[] = REPORT_FIELD_PATHS;
  for (const path of Object.keys(fields)) {
    if (!known.includes(path)) issue(`${path} is not a report field`);
  }
}

const PointerSchema = z.strictObject({
  regime: z.string().min(1),
  note: z.string().min(1),
});

const FieldMapSchema = z
  .strictObject({
    regimes: z.array(RegimeSchema).min(1),
    /** Regimes whose reports live elsewhere: the map points at them instead of mapping onto them. */
    pointers: z.array(PointerSchema),
    fields: z.record(z.string(), z.record(z.string(), MappingSchema)),
  })
  .superRefine((map, ctx) => {
    const issue: Issue = (message) => ctx.addIssue({ code: 'custom', message });
    const regimeIds = map.regimes.map((r) => r.id);
    if (new Set(regimeIds).size !== regimeIds.length) issue('duplicate regime id');
    checkFields(map.fields, regimeIds, issue);
  });

type ReportFieldMap = z.infer<typeof FieldMapSchema>;
type RegimeMapping = z.infer<typeof MappingSchema>;

export type { DoraFieldMap, Nis2FieldMap, RegimeMapping, ReportFieldMap };

/** Parse a field map; throws with every missing or unknown entry named. */
export function parseReportFieldMap(raw: unknown): ReportFieldMap {
  return FieldMapSchema.parse(raw);
}

export const REPORT_FIELD_MAP: ReportFieldMap = parseReportFieldMap(data);

/** The regime's mapping for a report field. */
export function regimeMapping(path: ReportFieldPath, regimeId: string): RegimeMapping | undefined {
  return REPORT_FIELD_MAP.fields[path]?.[regimeId];
}

/** The NIS2 regime's own map: its column of the report map, one entry per report field. */
const Nis2FieldMapSchema = z
  .strictObject({
    regime: z.literal('nis2'),
    name: z.string().min(1),
    url: z.url().startsWith('https://'),
    retrievedAt: RegimeSchema.shape.retrievedAt,
    fields: z.record(z.string(), MappingSchema),
  })
  .superRefine((map, ctx) => {
    const issue: Issue = (message) => ctx.addIssue({ code: 'custom', message });
    const known: readonly string[] = REPORT_FIELD_PATHS;
    for (const path of REPORT_FIELD_PATHS) {
      if (!map.fields[path]) issue(`report field ${path} is not mapped`);
    }
    for (const path of Object.keys(map.fields)) {
      if (!known.includes(path)) issue(`${path} is not a report field`);
    }
  });

type Nis2FieldMap = z.infer<typeof Nis2FieldMapSchema>;

export function parseNis2FieldMap(raw: unknown): Nis2FieldMap {
  return Nis2FieldMapSchema.parse(raw);
}

export const NIS2_FIELD_MAP: Nis2FieldMap = parseNis2FieldMap(nis2Data);

/** Annex I field numbers, so a DORA entry cannot name a field the template lacks. */
const ANNEX_I_NUMBERS: ReadonlySet<string> = new Set(annexI.fields.map((f) => f.number));

const DoraEntrySchema = z.union([
  z.strictObject({
    ref: z.string().regex(/^\d\.\d{1,2}$/, 'an Annex I field number such as 3.15'),
    label: z.string().min(1),
    basis: z.enum(['observed', 'inferred']),
  }),
  z.strictObject({ notApplicable: z.string().min(1) }),
]);

const DoraFieldMapSchema = z
  .strictObject({
    regime: z.literal('dora'),
    template: z.literal('annex-i'),
    version: z.string().min(1),
    url: z.url().startsWith('https://'),
    retrievedAt: RegimeSchema.shape.retrievedAt,
    /** Rediacc evidence path to the Annex I field it fills (D9 of PLAN-dora-incident-reporting). */
    fields: z.record(z.string(), DoraEntrySchema),
  })
  .superRefine((map, ctx) => {
    for (const [path, entry] of Object.entries(map.fields)) {
      if ('ref' in entry && !ANNEX_I_NUMBERS.has(entry.ref)) {
        ctx.addIssue({
          code: 'custom',
          message: `${path} names ${entry.ref}, not an Annex I field`,
        });
      }
    }
  });

type DoraFieldMap = z.infer<typeof DoraFieldMapSchema>;

export function parseDoraFieldMap(raw: unknown): DoraFieldMap {
  return DoraFieldMapSchema.parse(raw);
}

export const DORA_FIELD_MAP: DoraFieldMap = parseDoraFieldMap(doraData);

/** The per-regime map for a regime id; GDPR stays a column of the report map only. */
export function regimeFieldMap(regimeId: string): Nis2FieldMap | DoraFieldMap | undefined {
  if (regimeId === 'nis2') return NIS2_FIELD_MAP;
  if (regimeId === 'dora') return DORA_FIELD_MAP;
  return undefined;
}

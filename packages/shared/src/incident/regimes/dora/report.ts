/**
 * The DORA report model (D7 of PLAN-dora-incident-reporting): a report is a map from
 * Annex I field number to a fact, validated against `annex-i.json`, and a cyber-threat
 * notice is the same over `annex-iii.json`. The template data is copied from Implementing
 * Regulation (EU) 2025/302 (see the `source` block in each file); this module only
 * decides which fields a stage requires and checks values against the Annex II types.
 *
 * Required-by-stage follows the Annex II mandatory columns. A conditional column is
 * evaluated here when the condition reads other fields (3.25 needs 'Cybersecurity-related'
 * in 3.23); a condition that reads the entity's own circumstances (group membership, a
 * threshold only the entity can assess) is listed in `DORA_MANUAL_CONDITION_FIELDS` and
 * not enforced. Values the entity does not know yet may be sent as `not_yet_known` with
 * an estimate flag in an initial or intermediate report (2025/302 Art. 1(3)), never in a
 * final one.
 */
import { z } from 'zod';
import annexIData from './annex-i.json' with { type: 'json' };
import annexIIIData from './annex-iii.json' with { type: 'json' };

export const DORA_REPORT_STAGES = ['initial', 'intermediate', 'final', 'reclassification'] as const;
export type DoraReportStage = (typeof DORA_REPORT_STAGES)[number];

export type DoraFieldType =
  | 'choice'
  | 'multichoice'
  | 'countries'
  | 'currency'
  | 'lei'
  | 'boolean'
  | 'datetime'
  | 'duration'
  | 'integer'
  | 'percentage'
  | 'money'
  | 'text';

export type RequiredRule = 'yes' | 'no' | 'conditional';

export interface AnnexIField {
  number: string;
  label: string;
  section: 'general' | 'initial' | 'intermediate' | 'final';
  type: DoraFieldType;
  choices?: string[];
  required: { initial: RequiredRule; intermediate: RequiredRule; final: RequiredRule };
  conditions?: Partial<Record<'initial' | 'intermediate' | 'final', string>>;
}

export interface AnnexIIIField {
  number: string;
  label: string;
  type: DoraFieldType;
  choices?: string[];
  required: RequiredRule;
  condition?: string;
}

export const ANNEX_I_FIELDS = annexIData.fields as readonly AnnexIField[];
export const ANNEX_III_FIELDS = annexIIIData.fields as readonly AnnexIIIField[];
export const DORA_TEMPLATE_SOURCE = annexIData.source;

export const NOT_YET_KNOWN = 'not_yet_known';

const CONFIDENCES = ['low', 'medium', 'high'] as const;

const FactSchema = z.discriminatedUnion('basis', [
  z.strictObject({
    basis: z.enum(['observed', 'customer']),
    value: z.unknown(),
    estimate: z.boolean().optional(),
  }),
  z.strictObject({
    basis: z.literal('inferred'),
    confidence: z.enum(CONFIDENCES),
    reason: z.string().min(1).max(500),
    value: z.unknown(),
    estimate: z.boolean().optional(),
  }),
]);

export type DoraFact =
  | { basis: 'observed' | 'customer'; value: unknown; estimate?: boolean }
  | {
      basis: 'inferred';
      confidence: (typeof CONFIDENCES)[number];
      reason: string;
      value: unknown;
      estimate?: boolean;
    };
export interface DoraFields {
  [fieldNumber: string]: DoraFact | undefined;
}

export interface DoraReport {
  stage: DoraReportStage;
  fields: DoraFields;
}

export interface DoraContext {
  /** The entity falls within Directive (EU) 2022/2555; field 3.35 applies only then. */
  nis2Scope?: boolean;
}

export const PROBLEM_CODES = [
  'missing_required',
  'unknown_field',
  'bad_fact',
  'bad_choice',
  'bad_type',
  'not_yet_known_refused',
] as const;
export interface DoraProblem {
  field: string;
  code: (typeof PROBLEM_CODES)[number];
  message: string;
}
export interface DoraValidation {
  ok: boolean;
  problems: DoraProblem[];
}

// --- value checks (Annex II / Annex IV field types) ---

const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?$/;
const DURATION = /^\d{2,}:([01]\d|2[0-3]):[0-5]\d$/;
const LEI = /^[A-Z0-9]{18}[0-9]{2}$/;
const ALPHA2 = /^[A-Z]{2}$/;
const ALPHA3 = /^[A-Z]{3}$/;

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isNonNegativeNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

function validDate(v: string): boolean {
  const t = Date.parse(v.endsWith('Z') ? v : `${v}Z`);
  return Number.isFinite(t);
}

type ValueCheck = (value: unknown, choices: readonly string[]) => 'bad_choice' | 'bad_type' | null;
type FieldShape = { type: DoraFieldType; choices?: string[] };

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string');
const matches = (re: RegExp, v: unknown): boolean => typeof v === 'string' && re.test(v);
const typeOnly = (ok: boolean) => (ok ? null : ('bad_type' as const));

const checkChoice: ValueCheck = (v, choices) => {
  if (typeof v !== 'string') return 'bad_type';
  return choices.includes(v) ? null : 'bad_choice';
};
const checkMultichoice: ValueCheck = (v, choices) => {
  if (!isStringArray(v) || new Set(v).size !== v.length) return 'bad_type';
  return v.every((x) => choices.includes(x)) ? null : 'bad_choice';
};
// Percentages carry up to five characters with one decimal place (Annex II): 0 to 100 in tenths.
const isTenths = (v: unknown): boolean =>
  isNonNegativeNumber(v) && v <= 100 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9;

const VALUE_CHECKS: Record<DoraFieldType, ValueCheck> = {
  choice: checkChoice,
  multichoice: checkMultichoice,
  countries: (v) => typeOnly(isStringArray(v) && v.every((x) => ALPHA2.test(x))),
  currency: (v) => typeOnly(matches(ALPHA3, v)),
  lei: (v) => typeOnly(matches(LEI, v)),
  boolean: (v) => typeOnly(typeof v === 'boolean'),
  datetime: (v) => typeOnly(matches(DATETIME, v) && validDate(v as string)),
  duration: (v) => typeOnly(matches(DURATION, v)),
  integer: (v) => typeOnly(typeof v === 'number' && Number.isInteger(v) && v >= 0),
  percentage: (v) => typeOnly(isTenths(v)),
  money: (v) => typeOnly(isNonNegativeNumber(v)),
  text: (v) => typeOnly(isNonEmptyString(v)),
};

function valueProblem(field: FieldShape, value: unknown): 'bad_choice' | 'bad_type' | null {
  return VALUE_CHECKS[field.type](value, field.choices ?? []);
}

// --- conditions ---

type Predicate = (fields: DoraFields, ctx: DoraContext) => boolean;

const valueOf = (fields: DoraFields, n: string): unknown => fields[n]?.value;
const has = (fields: DoraFields, n: string): boolean => {
  const v = valueOf(fields, n);
  return v !== undefined && v !== NOT_YET_KNOWN;
};
const picks = (fields: DoraFields, n: string, choice: string): boolean => {
  const v = valueOf(fields, n);
  return Array.isArray(v) ? v.includes(choice) : v === choice;
};
const picksOther = (fields: DoraFields, n: string): boolean => {
  const v = valueOf(fields, n);
  return (
    Array.isArray(v) && v.some((c) => typeof c === 'string' && /other \(please specify\)/i.test(c))
  );
};

const CRITERION = {
  geographical: 'geographical spread',
  reputational: 'reputational impact',
  downtime: 'duration and service downtime',
  data: 'data losses',
} as const;
const CYBER = 'Cybersecurity-related';
const RECLASSIFIED = 'major incident reclassified as non-major';

/** Conditions that read other fields of the same report. */
const PREDICATES: Readonly<Record<string, Predicate>> = {
  '2.6': (f) => picks(f, '2.5', CRITERION.geographical),
  '2.10': (f) => picks(f, '1.1', RECLASSIFIED),
  '3.3': (f) => has(f, '3.16'),
  '3.10': (f) => typeof valueOf(f, '3.9') === 'number' && (valueOf(f, '3.9') as number) > 0,
  '3.11': (f) => typeof valueOf(f, '3.9') === 'number' && (valueOf(f, '3.9') as number) > 0,
  '3.13': (f) => picks(f, '2.5', CRITERION.reputational),
  '3.14': (f) => picks(f, '2.5', CRITERION.reputational),
  '3.17': (f) => picks(f, '2.5', CRITERION.downtime),
  '3.18': (f) => picks(f, '2.5', CRITERION.geographical),
  '3.19': (f) => picks(f, '2.5', CRITERION.geographical),
  '3.20': (f) => picks(f, '2.5', CRITERION.data),
  '3.21': (f) => picks(f, '2.5', CRITERION.data),
  '3.24': (f) => picksOther(f, '3.23'),
  '3.25': (f) => picks(f, '3.23', CYBER),
  '3.26': (f) => picksOther(f, '3.25'),
  '3.29': (f) => picks(f, '3.28', 'Yes'),
  '3.32': (f) => picks(f, '3.31', 'Other (please specify)'),
  '3.34': (f) => valueOf(f, '3.33') === true,
  '3.35': (f, ctx) => picks(f, '3.23', CYBER) && ctx.nis2Scope === true,
  '4.4': (f) => picksOther(f, '4.2'),
};
// Not listed: 3.8, 3.9 and 3.16 read circumstances the report cannot see (a threshold met, a
// transaction or downtime at all), so the entity decides.

const conditionalNumbers = (f: AnnexIField): boolean =>
  f.required.initial === 'conditional' ||
  f.required.intermediate === 'conditional' ||
  f.required.final === 'conditional';

/** Annex I fields whose condition depends on the entity's own circumstances: not enforced. */
export const DORA_MANUAL_CONDITION_FIELDS: readonly string[] = ANNEX_I_FIELDS.filter(
  (f) => conditionalNumbers(f) && !(f.number in PREDICATES)
).map((f) => f.number);

function required(
  field: AnnexIField,
  stage: DoraReportStage,
  fields: DoraFields,
  ctx: DoraContext
): boolean {
  // A reclassification notice carries the initial template columns plus 2.10 (Art. 5).
  if (stage === 'reclassification' && field.number === '2.10') return true;
  const column = stage === 'reclassification' ? 'initial' : stage;
  const rule = field.required[column];
  if (rule === 'yes') return true;
  if (rule === 'no') return false;
  const predicate = PREDICATES[field.number];
  return predicate ? predicate(fields, ctx) : false;
}

function checkFact(
  number: string,
  field: { type: DoraFieldType; choices?: string[] },
  raw: unknown,
  allowNotYetKnown: boolean,
  problems: DoraProblem[]
): void {
  const parsed = FactSchema.safeParse(raw);
  if (!parsed.success) {
    problems.push({
      field: number,
      code: 'bad_fact',
      message: 'a fact needs basis and, for an inferred one, confidence and reason',
    });
    return;
  }
  const fact = parsed.data;
  if (fact.value === NOT_YET_KNOWN) {
    if (!allowNotYetKnown) {
      problems.push({
        field: number,
        code: 'not_yet_known_refused',
        message: 'not_yet_known is accepted in an initial or intermediate report only',
      });
    } else if (fact.basis !== 'customer' || fact.estimate !== true) {
      problems.push({
        field: number,
        code: 'bad_fact',
        message: 'not_yet_known needs basis customer and the estimate flag',
      });
    }
    return;
  }
  const bad = valueProblem(field, fact.value);
  if (bad) {
    problems.push({
      field: number,
      code: bad,
      message: `value does not fit the Annex II type ${field.type}`,
    });
  }
}

/** The Annex I fields the report's stage asks for, given what its other fields say, in template order. */
export function requiredDoraFields(report: DoraReport, ctx: DoraContext = {}): string[] {
  return ANNEX_I_FIELDS.filter((f) => required(f, report.stage, report.fields, ctx)).map(
    (f) => f.number
  );
}

/** Validate a DORA Annex I report for a stage; the problems name field numbers. */
export function validateDoraReport(report: DoraReport, ctx: DoraContext = {}): DoraValidation {
  const problems: DoraProblem[] = [];
  const known = new Map(ANNEX_I_FIELDS.map((f) => [f.number, f]));
  const allowNotYetKnown = report.stage === 'initial' || report.stage === 'intermediate';

  for (const [number, raw] of Object.entries(report.fields)) {
    const field = known.get(number);
    if (!field) {
      problems.push({
        field: number,
        code: 'unknown_field',
        message: 'not an Annex I field number',
      });
      continue;
    }
    checkFact(number, field, raw, allowNotYetKnown, problems);
  }
  for (const number of requiredDoraFields(report, ctx)) {
    if (report.fields[number] === undefined) {
      problems.push({
        field: number,
        code: 'missing_required',
        message: `${known.get(number)?.label} is required in the ${report.stage} report`,
      });
    }
  }
  if (report.stage === 'reclassification' && valueOf(report.fields, '1.1') !== RECLASSIFIED) {
    problems.push({
      field: '1.1',
      code: 'bad_choice',
      message: 'a reclassification names its type in 1.1',
    });
  }
  return { ok: problems.length === 0, problems: sortProblems(problems) };
}

/** Validate an Annex III cyber-threat notice. Every conditional there is the entity's to judge. */
export function validateDoraThreatNotice(fields: DoraFields): DoraValidation {
  const problems: DoraProblem[] = [];
  const known = new Map(ANNEX_III_FIELDS.map((f) => [f.number, f]));
  for (const [number, raw] of Object.entries(fields)) {
    const field = known.get(number);
    if (!field) {
      problems.push({
        field: number,
        code: 'unknown_field',
        message: 'not an Annex III field number',
      });
      continue;
    }
    checkFact(number, field, raw, false, problems);
  }
  for (const field of ANNEX_III_FIELDS) {
    if (fields[field.number] === undefined && field.required === 'yes') {
      problems.push({
        field: field.number,
        code: 'missing_required',
        message: `${field.label} is required`,
      });
    }
  }
  return { ok: problems.length === 0, problems: sortProblems(problems) };
}

function sortProblems(problems: DoraProblem[]): DoraProblem[] {
  const order = (n: string) => n.split('.').map(Number);
  return [...problems].sort((a, b) => {
    const [a1 = 0, a2 = 0] = order(a.field);
    const [b1 = 0, b2 = 0] = order(b.field);
    return a1 - b1 || a2 - b2;
  });
}

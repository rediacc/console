/**
 * The DORA assessment model (D6 of PLAN-dora-incident-reporting): the entity's inputs per
 * criterion of Delegated Regulation (EU) 2024/1772 and a pure `assess` that shows which
 * Art. 9 thresholds the inputs meet and what Art. 8 implies. It never decides: the
 * classification (`major`, `not_major`) with its instant and person is the entity's, and
 * lives outside this module.
 *
 * Each criterion is a fact the entity answered (`customer`) or Rediacc pre-filled from
 * evidence (`inferred`, with an evidence link). A criterion not yet answered is absent
 * and listed in `missing`.
 */
import { z } from 'zod';

export const doraFact = z.object({
  met: z.boolean(),
  source: z.enum(['customer', 'inferred']),
  /** Link to the evidence behind the answer, for example a detector finding. */
  evidence: z.string().optional(),
});
export interface DoraFact {
  met: boolean;
  source: 'customer' | 'inferred';
  evidence?: string | undefined;
}

/** Art. 9 thresholds, in the order they are reported. 9(4) and 9(5)(b) are conditions of their own. */
export const DORA_THRESHOLD_KEYS = [
  'art9_1_clients',
  'art9_2_reputation',
  'art9_3_duration',
  'art9_4_geographic',
  'art9_5a_data_losses',
  'art9_5b_malicious_access',
  'art9_6_economic',
] as const;
export type DoraThresholdKey = (typeof DORA_THRESHOLD_KEYS)[number];

/** The choices of Annex I field 4.1, the high-level classification of root causes. */
export const DORA_ROOT_CAUSES = [
  'malicious actions',
  'process failure',
  'system failure / malfunction',
  'human error',
  'external event',
] as const;

/** Strict: a misspelt criterion is refused, never dropped as if it had not been answered. */
export const doraAssessmentInputs = z.strictObject({
  /** Art. 6: the incident affected critical services (6(c): successful, malicious, unauthorised access). */
  art6_critical_services: doraFact.optional(),
  /** Art. 9(1): clients, financial counterparts and transactions affected (Art. 1). */
  art9_1_clients: doraFact.optional(),
  /** Art. 9(2): reputational impact (Art. 2). */
  art9_2_reputation: doraFact.optional(),
  /** Art. 9(3): duration and service downtime (Art. 3). */
  art9_3_duration: doraFact.optional(),
  /** Art. 9(4): geographical spread over Member States (Art. 4). */
  art9_4_geographic: doraFact.optional(),
  /** Art. 9(5)(a): data losses (Art. 5), confidentiality included. */
  art9_5a_data_losses: doraFact.optional(),
  /** Art. 9(5)(b): malicious unauthorised access that may cause data losses. */
  art9_5b_malicious_access: doraFact.optional(),
  /** Art. 9(6): economic impact (Art. 7). */
  art9_6_economic: doraFact.optional(),
  /** Field 4.1, by which Art. 8(2) groups recurring incidents. It meets no threshold. */
  root_causes: z.array(z.enum(DORA_ROOT_CAUSES)).max(DORA_ROOT_CAUSES.length).optional(),
});
export interface DoraAssessmentInputs {
  art6_critical_services?: DoraFact | undefined;
  art9_1_clients?: DoraFact | undefined;
  art9_2_reputation?: DoraFact | undefined;
  art9_3_duration?: DoraFact | undefined;
  art9_4_geographic?: DoraFact | undefined;
  art9_5a_data_losses?: DoraFact | undefined;
  art9_5b_malicious_access?: DoraFact | undefined;
  art9_6_economic?: DoraFact | undefined;
  root_causes?: (typeof DORA_ROOT_CAUSES)[number][] | undefined;
}

export type Art81Reason = 'malicious_access' | 'two_thresholds';

export interface DoraAssessmentResult {
  /** Art. 9 thresholds the inputs meet, in `DORA_THRESHOLD_KEYS` order. */
  thresholdsMet: DoraThresholdKey[];
  /** Criteria with no answer yet. */
  missing: Array<'art6_critical_services' | DoraThresholdKey>;
  criticalServices: boolean;
  /** Art. 8(1): critical services plus 9(5)(b) or two or more other Art. 9 thresholds. */
  art8_1: { meets: boolean; reason?: Art81Reason };
}

export function assess(input: DoraAssessmentInputs): DoraAssessmentResult {
  const inputs = doraAssessmentInputs.parse(input);
  const thresholdsMet = DORA_THRESHOLD_KEYS.filter((k) => inputs[k]?.met === true);
  const missing = (['art6_critical_services', ...DORA_THRESHOLD_KEYS] as const).filter(
    (k) => inputs[k] === undefined
  );
  const criticalServices = inputs.art6_critical_services?.met === true;

  let reason: Art81Reason | undefined;
  if (criticalServices) {
    if (inputs.art9_5b_malicious_access?.met === true) reason = 'malicious_access';
    else if (thresholdsMet.length >= 2) reason = 'two_thresholds';
  }
  return {
    thresholdsMet,
    missing,
    criticalServices,
    art8_1: reason ? { meets: true, reason } : { meets: false },
  };
}

export interface RecurringCandidate {
  id: string;
  /** Root-cause category (field 4.1 of the report); absent incidents are not grouped. */
  rootCause?: string;
  occurredAt: string;
  major: boolean;
}

export interface RecurringGroup {
  rootCause: string;
  incidentIds: string[];
}

const MIN_RECURRING = 3;
const WINDOW_MONTHS = 6;

/**
 * Art. 8(2): non-major incidents with one root cause, three or more within 6 months of `now`,
 * for the entity to review as one possible major incident. Ids keep input order.
 */
export function recurringNonMajor(
  rows: readonly RecurringCandidate[],
  now: string
): RecurringGroup[] {
  const end = new Date(now);
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - WINDOW_MONTHS);
  // A day the earlier month does not have counts from that month's last day.
  if (start.getUTCDate() !== end.getUTCDate()) start.setUTCDate(0);
  const byCause = new Map<string, string[]>();
  for (const r of rows) {
    if (r.major || !r.rootCause) continue;
    const t = new Date(r.occurredAt).getTime();
    if (Number.isNaN(t) || t < start.getTime() || t > end.getTime()) continue;
    const ids = byCause.get(r.rootCause) ?? [];
    ids.push(r.id);
    byCause.set(r.rootCause, ids);
  }
  return [...byCause]
    .filter(([, ids]) => ids.length >= MIN_RECURRING)
    .map(([rootCause, incidentIds]) => ({ rootCause, incidentIds }));
}

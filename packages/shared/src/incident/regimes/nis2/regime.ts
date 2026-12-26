/**
 * The NIS2 regime: a thin adapter over the shipped `incidentClocks` and `clockState`,
 * so its output stays byte-identical to the direct calls.
 */
import { z } from 'zod';
import { type ClockState, clockState, incidentClocks } from '../../clocks.js';
import type {
  RegimeClock,
  RegimeClockInput,
  RegimeDefinition,
  RegimeStage,
  RegimeSubmission,
} from '../types.js';

const STAGES: readonly RegimeStage[] = [
  {
    id: 'early-warning',
    labelKey: 'regimeReport.nis2.stage.earlyWarning',
    repeatable: false,
    anchor: { kind: 'awareness' },
  },
  {
    id: 'notification',
    labelKey: 'regimeReport.nis2.stage.notification',
    repeatable: false,
    anchor: { kind: 'awareness' },
  },
  {
    id: 'final',
    labelKey: 'regimeReport.nis2.stage.final',
    repeatable: false,
    anchor: { kind: 'submission', stage: 'notification' },
  },
];

function nis2Clocks(input: RegimeClockInput): RegimeClock[] {
  const submitted = new Map<string, string>();
  for (const s of input.submissions ?? []) submitted.set(s.stage, s.submittedAt);
  const clocks = incidentClocks({
    awareAt: input.awareAt,
    notifiedAt: submitted.get('notification') ?? null,
  });
  const make = (stage: string, strictDue: string, anchor: string): RegimeClock => ({
    stage,
    strictDue,
    anchor,
    state: submitted.has(stage)
      ? 'met'
      : (clockState(strictDue, input.now, false) as Exclude<ClockState, 'done'>),
  });
  return [
    make('early-warning', clocks.earlyWarningDue, 'awareness'),
    make('notification', clocks.notificationDue, 'awareness'),
    make(
      'final',
      clocks.finalReportDue,
      clocks.finalReportFrom === 'notified_at' ? 'notification' : 'notification_due'
    ),
  ];
}

/** The instants of an incident record that stand for NIS2 filings. */
export interface Nis2IncidentInstants {
  notifiedAt: string | null;
  closedAt: string | null;
}

/**
 * The recorded NIS2 filings plus those the incident record itself stands for: its notification
 * instant covers the early warning and the notification, and closing it ends the final report.
 */
export function nis2Submissions(
  incident: Nis2IncidentInstants,
  recorded: readonly RegimeSubmission[] = []
): RegimeSubmission[] {
  const { notifiedAt, closedAt } = incident;
  const implied: RegimeSubmission[] = [];
  if (notifiedAt !== null) {
    implied.push({ stage: 'early-warning', submittedAt: notifiedAt });
    implied.push({ stage: 'notification', submittedAt: notifiedAt });
  }
  if (closedAt !== null) implied.push({ stage: 'final', submittedAt: closedAt });
  const filed = new Set(recorded.map((s) => s.stage));
  return [...recorded, ...implied.filter((s) => !filed.has(s.stage))];
}

/** The NIS2 clocks of one incident record at `now`, in stage order. */
export function nis2IncidentClocks(
  incident: Nis2IncidentInstants & { awareAt: string },
  now: Date,
  recorded: readonly RegimeSubmission[] = []
): RegimeClock[] {
  return nis2Clocks({
    awareAt: incident.awareAt,
    submissions: nis2Submissions(incident, recorded),
    now,
  });
}

export const NIS2_REGIME: RegimeDefinition = {
  id: 'nis2',
  version: '2022/2555 Art. 23',
  name: 'NIS2',
  sources: [
    {
      title: 'Directive (EU) 2022/2555 (NIS2), Article 23',
      url: 'http://data.europa.eu/eli/dir/2022/2555/oj',
      retrievedAt: '2026-12-14',
    },
  ],
  stages: STAGES,
  clocks: nis2Clocks,
  // The NIS2 report keeps its own `IncidentReport` model and report-field-map.json.
  templateFields: [],
  fieldMap: {},
  orgSettings: z.strictObject({}),
  incidentSettings: z.strictObject({}),
  access: 'included',
  exports: ['json', 'pdf', 'stix'],
};

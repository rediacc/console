/** The NIS2 clocks of an incident record, against the direct clock calls every surface used before the registry. */
import { describe, expect, it } from 'vitest';
import { clockState, incidentClocks } from '../clocks.js';
import { nis2IncidentClocks, nis2Submissions } from '../regimes/nis2/regime.js';

const AWARE = '2026-01-31T10:00:00.000Z';
const NOTIFIED = '2026-02-02T08:00:00.000Z';
const CLOSED = '2026-02-20T08:00:00.000Z';
const TIMES = [
  '2026-01-31T11:00',
  '2026-02-01T08:00',
  '2026-02-05T00:00',
  '2026-04-01T00:00',
] as const;

describe('nis2IncidentClocks', () => {
  it('gives the instants and states of the direct calls for every record and time', () => {
    for (const notifiedAt of [null, NOTIFIED]) {
      for (const closedAt of [null, CLOSED]) {
        for (const at of TIMES) {
          const now = new Date(`${at}:00.000Z`);
          const due = incidentClocks({ awareAt: AWARE, notifiedAt });
          const direct = [
            [due.earlyWarningDue, clockState(due.earlyWarningDue, now, notifiedAt !== null)],
            [due.notificationDue, clockState(due.notificationDue, now, notifiedAt !== null)],
            [due.finalReportDue, clockState(due.finalReportDue, now, closedAt !== null)],
          ];
          const clocks = nis2IncidentClocks({ awareAt: AWARE, notifiedAt, closedAt }, now);
          expect(clocks.map((c) => [c.strictDue, c.state === 'met' ? 'done' : c.state])).toEqual(
            direct
          );
        }
      }
    }
  });

  it('keeps a recorded filing over the instant of the record', () => {
    const recorded = [{ stage: 'notification', submittedAt: '2026-02-01T08:00:00.000Z' }];
    expect(nis2Submissions({ notifiedAt: NOTIFIED, closedAt: null }, recorded)).toEqual([
      ...recorded,
      { stage: 'early-warning', submittedAt: NOTIFIED },
    ]);
    const clocks = nis2IncidentClocks(
      { awareAt: AWARE, notifiedAt: null, closedAt: null },
      new Date('2026-02-01T09:00:00.000Z'),
      recorded
    );
    expect(clocks[2]).toMatchObject({
      strictDue: '2026-03-01T08:00:00.000Z',
      anchor: 'notification',
    });
  });
});

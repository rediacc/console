/** The deadline clocks of an incident per regime, and the NIS2 clocks `rdc incident` always showed. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../account/account-client.js', () => ({ accountServerFetch: vi.fn() }));

import {
  ForensicsClient,
  type ForensicsFetch,
  ForensicsTicket,
  type IncidentRecord,
  type IncidentRegime,
  withForensicsTicket,
} from '../client.js';
import { changedIncidentView, incidentDetailLines, incidentView, withClocks } from '../incident.js';

const NOW = new Date('2026-02-02T12:00:00.000Z');

const RECORD: IncidentRecord = {
  id: 'inc-1',
  scopeKind: 'machine',
  scopeRef: 'm1',
  windowFrom: '2026-01-31T09:00:00.000Z',
  windowTo: '2026-01-31T10:30:00.000Z',
  status: 'declared',
  declaredBy: 'u',
  declaredAt: '2026-01-31T10:30:00.000Z',
  awareAt: '2026-01-31T10:00:00.000Z',
  notifiedAt: null,
  containedAt: null,
  closedAt: null,
  closedBy: null,
  forkRef: null,
  steps: [],
  releaseAt: null,
};

/** What `withClocks` wrote for these records before it read the registry. */
const OPEN =
  '[{"name":"earlyWarning","dueAt":"2026-02-01T10:00:00.000Z","state":"overdue"},' +
  '{"name":"notification","dueAt":"2026-02-03T10:00:00.000Z","state":"pending"},' +
  '{"name":"finalReport","dueAt":"2026-03-03T10:00:00.000Z","state":"pending"}]';
const NOTIFIED_AND_CLOSED =
  '[{"name":"earlyWarning","dueAt":"2026-02-01T10:00:00.000Z","state":"done"},' +
  '{"name":"notification","dueAt":"2026-02-03T10:00:00.000Z","state":"done"},' +
  '{"name":"finalReport","dueAt":"2026-03-02T08:00:00.000Z","state":"done"}]';

const NIS2: IncidentRegime = { id: 'nis2', name: 'NIS2', clocks: [], submissions: [] };
const DORA: IncidentRegime = {
  id: 'dora',
  name: 'DORA',
  clocks: [
    {
      stage: 'initial',
      label: 'Initial notification',
      strictDue: '2026-02-01T10:00:00.000Z',
      relaxedDue: '2026-02-02T11:00:00.000Z',
      relaxedRule: 'Art. 5(4)',
      anchor: 'awareness',
      state: 'pending',
    },
  ],
  submissions: [],
};

const clientFor = (answer: () => Promise<unknown>) =>
  new ForensicsClient(vi.fn(answer) as unknown as ForensicsFetch);

describe('incident clocks per regime', () => {
  it('keeps the NIS2 clocks byte for byte', () => {
    expect(JSON.stringify(withClocks(RECORD, NOW, [NIS2]).clocks)).toBe(OPEN);
    expect(JSON.stringify(withClocks(RECORD, NOW, [NIS2, DORA]).clocks)).toBe(OPEN);
    const closed = {
      ...RECORD,
      notifiedAt: '2026-02-02T08:00:00.000Z',
      closedAt: '2026-02-20T08:00:00.000Z',
    };
    expect(JSON.stringify(withClocks(closed, NOW).clocks)).toBe(NOTIFIED_AND_CLOSED);
  });

  it('prints another regime with the strict deadline first and the relaxed one below', async () => {
    const client = clientFor(() => Promise.resolve({ regimes: [NIS2, DORA] }));
    const lines = incidentDetailLines(await incidentView(client, RECORD, NOW)).split('\n');
    expect(lines.slice(-2)).toEqual([
      'DORA: Initial notification due 2026-02-01T10:00:00.000Z (pending)',
      '  Relaxed deadline 2026-02-02T11:00:00.000Z: Art. 5(4)',
    ]);
    const alone = incidentDetailLines(withClocks(RECORD, NOW, [NIS2]));
    expect(alone.split('\n').at(-1)).toBe('Final report due 2026-03-03T10:00:00.000Z (pending)');
  });

  it('says so when a served read cannot see the regimes, and asks for none', async () => {
    const fetchFn = vi.fn();
    const client = new ForensicsClient(fetchFn as unknown as ForensicsFetch);
    const view = await withForensicsTicket(new ForensicsTicket('t'), () =>
      incidentView(client, RECORD, NOW)
    );
    expect(fetchFn).not.toHaveBeenCalled();
    expect(view.regimes).toBeNull();
    expect(incidentDetailLines(view)).toContain('Only the NIS2 deadlines are shown');
  });

  it('fails a status whose regimes cannot be read, but never a change that already happened', async () => {
    const client = clientFor(() => Promise.reject(new Error('offline')));
    await expect(incidentView(client, RECORD, NOW)).rejects.toThrow('offline');
    const view = await changedIncidentView(client, RECORD, NOW);
    expect(view.regimes).toBeNull();
    expect(JSON.stringify(view.clocks)).toBe(OPEN);
  });
});

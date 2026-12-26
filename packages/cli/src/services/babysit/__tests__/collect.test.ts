import { describe, expect, it } from 'vitest';
import { collectBabysitFindings, commandProducers } from '../collect.js';

const healthy = { findings: [] };
const restartLoop = {
  findings: [
    {
      code: 'container.restart-loop',
      severity: 'error',
      subject: 'shop/web',
      detail: 'restarts every 40 s',
    },
  ],
};
const exited = {
  containers: [
    { name: 'worker', repository: 'shop', state: 'exited', status: 'Exited (2) 1 minute ago' },
  ],
};

describe('collectBabysitFindings', () => {
  it('maps health, forensics and backup reads into findings of the checked sources', async () => {
    const out = await collectBabysitFindings(
      {
        machines: async () => ['m1', 'm2'],
        health: async (m) => (m === 'm1' ? restartLoop : healthy),
        containers: async (m) => (m === 'm2' ? exited : { containers: [] }),
        backupStreams: async () => [
          { streamId: 's1', lastRunStatus: 'failed', lastRunReasonCode: 'timeout' },
        ],
      },
      new Date('2026-12-01T12:00:00Z')
    );
    expect(out.sources).toEqual(['health', 'forensics', 'backup']);
    expect(
      out.findings
        .map((f) => [f.source, f.code, f.subject])
        .sort((a, b) => a.join().localeCompare(b.join()))
    ).toEqual([
      ['backup', 'backup.failed', 's1'],
      ['forensics', 'container.exited', 'm2: shop/worker'],
      ['health', 'container.restart-loop', 'm1: shop/web'],
    ]);
    expect(out.failures).toEqual([]);
  });

  it('leaves a source unchecked when one machine cannot be read, so nothing looks cleared', async () => {
    const out = await collectBabysitFindings({
      machines: async () => ['m1', 'm2'],
      health: (m) =>
        m === 'm2'
          ? Promise.reject(new Error('ssh: connection refused'))
          : Promise.resolve(restartLoop),
      containers: async () => exited,
    });
    expect(out.sources).toEqual(['forensics']);
    expect(out.findings.every((f) => f.source === 'forensics')).toBe(true);
    expect(out.failures).toEqual([
      { source: 'health', machine: 'm2', error: 'ssh: connection refused' },
    ]);
  });

  it('checks nothing from the machines when the machine list cannot be read', async () => {
    const out = await collectBabysitFindings({
      machines: () => Promise.reject(new Error('config locked')),
      health: async () => healthy,
      containers: async () => ({ containers: [] }),
    });
    expect(out.sources).toEqual([]);
    expect(out.findings).toEqual([]);
  });

  it('checks no machine source when the active config names no machine', async () => {
    const out = await collectBabysitFindings({
      machines: async () => [],
      health: async () => healthy,
      containers: async () => ({ containers: [] }),
    });
    expect(out.sources).toEqual([]);
  });

  it('names backup only when the run can read backup status', async () => {
    const out = await collectBabysitFindings({
      machines: async () => ['m1'],
      health: async () => healthy,
      containers: async () => ({ containers: [] }),
    });
    expect(out.sources).toEqual(['health', 'forensics']);
  });

  it('reads through rdc machine health and machine status --containers', async () => {
    const calls: unknown[] = [];
    const out = await collectBabysitFindings(
      commandProducers({
        machines: async () => ['m1'],
        read: (pathKey, machine, params) => {
          calls.push([pathKey, machine, params]);
          return Promise.resolve(pathKey === 'machine health' ? restartLoop : exited);
        },
      })
    );
    expect(calls.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))).toEqual([
      ['machine health', 'm1', {}],
      ['machine status', 'm1', { containers: true }],
    ]);
    expect(out.findings.map((f) => f.code).sort((a, b) => a.localeCompare(b))).toEqual([
      'container.exited',
      'container.restart-loop',
    ]);
  });
});

describe('commandProducers advisory read (DT9)', () => {
  it('reads the machine scan through the contract path and yields advisory findings', async () => {
    const calls: string[] = [];
    const producers = commandProducers({
      machines: async () => ['m1'],
      read: (pathKey, machine) => {
        calls.push(`${pathKey}@${machine}`);
        if (pathKey === 'repo scan') {
          return Promise.resolve({
            verdicts: [{ repo: 'shop', container: 'web', advisoryId: 'CVE-1', verdict: 'exposed' }],
          });
        }
        return Promise.resolve(
          pathKey === 'machine health' ? { findings: [] } : { containers: [] }
        );
      },
      advisory: true,
    });
    const out = await collectBabysitFindings(producers);
    expect(calls).toContain('repo scan@m1');
    expect(out.sources).toContain('advisory');
    expect(out.findings.map((f) => f.code)).toEqual(['advisory.exposed']);
  });
});

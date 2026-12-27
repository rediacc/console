import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ said: [] as string[] }));
vi.mock('../../services/core/output.js', async (orig) => {
  const say = (text: string) => void h.said.push(text);
  const real = await orig<typeof import('../../services/core/output.js')>();
  return { ...real, outputService: { info: say, success: say, warn: say, print: vi.fn() } };
});

import { resolveStepHandler } from '../../services/jobs/steps.js';
import { settleRestore } from '../backup-restore-chunk.js';

vi.mock('../../utils/ai-asking.js', () => ({ isAiAsking: () => false }));

const finished = { kind: 'finished', result: { success: true, exitCode: 0 } } as never;
const text = 'shop arrived with no network';
const command = 'sudo renet repository policy set --name x --egress registry';

beforeEach(() => {
  h.said = [];
});

describe('the last sentences of a restore', () => {
  it('names the start and that autostart is off', () => {
    settleRestore(finished, 'shop:latest', 'web-2', []);
    expect(h.said.join('\n')).toContain('rdc repo up shop');
    expect(h.said.at(-1)).toContain('rdc repo admin autostart enable shop');
    expect(h.said.at(-1)).toContain('"web-2"');
  });

  it('with --up only autostart is left to say', () => {
    settleRestore(finished, 'shop:latest', 'web-2', [{ name: 'restoreDeploy' } as never]);
    expect(h.said.join('\n')).not.toContain('rdc repo up');
    expect(h.said.at(-1)).toContain('autostart enable shop');
  });

  it('a copy hears nothing of autostart', () => {
    settleRestore(finished, 'shop:test', 'web-2', [], true);
    expect(h.said.join('\n')).not.toContain('autostart');
  });
});

describe('what the machine says of the copy', () => {
  const step = async (name: string, answer: object, params: object) => {
    const handler = await resolveStepHandler(name);
    const output = `[x] ${JSON.stringify(answer)}\n`;
    await handler({ jobId: 'j', machine: 'web-2', params, output, state: 'succeeded' } as never);
  };

  it.each(['pull_result', 'migrate_result'])('is said after a transfer: %s', async (key) => {
    await step('reportTransfer', { [key]: { arrived: { text, command } } }, { repo: 'shop' });
    expect(h.said).toEqual([`${text}. On web-2: ${command}`]);
  });

  it('is left to the numbers of a push, which say it once', async () => {
    await step('reportTransfer', { push_result: { arrived: { text, command } } }, { repo: 'shop' });
    expect(h.said).toEqual([]);
  });

  it('is said after a restore from a backup', async () => {
    const record = { status: 'restored', snapshotId: 's', cellsTotal: 1, chunksFetched: 1 };
    await step('reportRestoreStats', { ...record, arrived: { text, command } }, {});
    expect(h.said).toContain(`${text}. On web-2: ${command}`);
  });
});

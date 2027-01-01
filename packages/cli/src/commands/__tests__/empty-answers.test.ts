/**
 * A command that reads answers a JSON reader with one document, also when there is nothing to list. These printed only a line of text.
 */

import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderBackupScheduleStatus } from '../../services/backup/backup-schedule-status-view.js';
import { outputService } from '../../services/core/output.js';
import { setCurrentOutputFormat } from '../../services/core/output-format.js';
import { createOutputState, runInRequestContext } from '../../services/core/request-context.js';
import { renderBrowseListing } from '../backup-storage-browse.js';
import { registerInfraCommands } from '../machine/infra.js';
import { runContainerHealthCheck, runServiceStabilityCheck } from '../machine/status-checks.js';

const cache = vi.hoisted(() => ({ entries: [] as object[] }));
vi.mock('../../services/account/cert-cache.js', () => ({
  getCertStatus: () => Promise.resolve(cache.entries),
}));

/** The documents that a run prints in the given format. */
async function printed(format: 'json' | 'table', body: () => Promise<void> | void) {
  setCurrentOutputFormat(format);
  const ctx = {
    output: createOutputState(),
    stdout: [] as (string | Uint8Array)[],
    stderr: [] as string[],
  };
  await runInRequestContext(ctx, async () => {
    outputService.setCommandContext('test cmd', Date.now());
    await body();
  });
  return ctx.stdout.join('');
}

const nothing = {} as unknown as ListResult;
const same = (guid: string) => guid;
const EMPTY_LISTING = JSON.stringify({ source: 'chunk-store', entries: [], truncated: false });
const tlsStatus = async (format: string): Promise<void> => {
  const program = new Command('rdc').option('-o, --output <format>', '', 'table');
  registerInfraCommands(program.command('machine'), program);
  await program.parseAsync([
    ...['node', 'rdc', '-o', format],
    ...['machine', 'infra', 'tls', 'status'],
  ]);
};

const EMPTY: [string, (format: 'json' | 'table') => Promise<void> | void][] = [
  ['machine status --health-check', (f) => runContainerHealthCheck(nothing, f, same)],
  ['machine status --stability-check', (f) => runServiceStabilityCheck(nothing, f, same)],
  [
    'backup browse',
    () => renderBrowseListing(EMPTY_LISTING, { repo: 'shop', snapshot: '', limit: '10' }),
  ],
  ['machine infra tls status', tlsStatus],
];

describe('an answer with nothing to list', () => {
  beforeEach(() => {
    cache.entries = [];
  });
  afterEach(() => {
    setCurrentOutputFormat('table');
    process.exitCode = undefined;
  });

  it.each(EMPTY)('%s is one JSON document', async (_command, body) => {
    const text = await printed('json', () => body('json'));
    expect(JSON.parse(text)).toMatchObject({ success: true, data: [], errors: null });
  });

  it.each(EMPTY)('%s prints no empty table', async (_command, body) => {
    expect(await printed('table', () => body('table'))).toBe('');
  });

  it('machine status --health-check says that it could not look, with an empty list', async () => {
    const unknown = { repositories: [{ name: 'g', look_error: 'cut' }] } as unknown as ListResult;
    const text = await printed('json', () => runContainerHealthCheck(unknown, 'json', same));
    expect(JSON.parse(text)).toMatchObject({
      ...{ success: false, data: [] },
      errors: [{ code: 'NOT_CHECKED', exitCode: 2 }],
    });
  });

  it('backup status without a strategy says so, and names the commands that make one', async () => {
    const text = await printed('json', () => {
      renderBackupScheduleStatus('m1', [], '');
    });
    const answer = JSON.parse(text);
    expect(answer).toMatchObject({
      ...{ success: false, data: [] },
      errors: [{ code: 'PROBLEMS_FOUND', exitCode: 1, message: expect.stringContaining('m1') }],
    });
    const runs = answer.errors[0].next.options.map((o: { run: string }) => o.run);
    expect(runs).toEqual([
      expect.stringMatching(/^rdc backup strategy set /),
      'rdc backup strategy bind <strategy> -m m1',
    ]);
    const table = await printed('table', () => {
      renderBackupScheduleStatus('m1', [], '');
    });
    expect(table).toBe('');
  });

  it('machine infra tls status is one document for all domains', async () => {
    const entry = (baseDomain: string) => ({
      ...{ baseDomain, updatedAt: '2026-12-24T16:05:09.000Z', sourceMachine: 'm1' },
      ...{ certCount: 1, compressedSize: '1 KB', rawSize: '2 KB' },
      certs: { [`a.${baseDomain}`]: '2027-02-01T23:30:00.000Z' },
    });
    cache.entries = [entry('example.com'), entry('example.org')];
    const text = await printed('json', () => tlsStatus('json'));
    expect(JSON.parse(text).data).toEqual(
      ['example.com', 'example.org'].map((baseDomain) => ({
        ...{ domain: `a.${baseDomain}`, expires: '2027-02-01T23:30:00Z', baseDomain },
        ...{ updatedAt: '2026-12-24T16:05:09Z', machine: 'm1' },
      }))
    );
  });
});

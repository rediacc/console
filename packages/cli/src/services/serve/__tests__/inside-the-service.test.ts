/**
 * What the command service starts by itself does not pass the command route, which refuses a run of a whole server that the
 * account server did not let in: a fix of an unattended run, and a call of the assistant or of a connected AI, whose approval
 * is judged where the call is made. All of them end in the one dispatch.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { approvalOf } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AgenticFinding } from '@rediacc/shared/findings';
import { describe, expect, it, vi } from 'vitest';
import { contractReversibility } from '../../../config/command-reversibility.js';

const seen = vi.hoisted(() => ({
  runs: [] as { pathKey: string; argv: string[]; proof: unknown }[],
}));
vi.mock('../command-dispatch.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../command-dispatch.js')>();
  return {
    ...real,
    dispatchCommand: ({ prepared }: Parameters<typeof real.dispatchCommand>[0]) => {
      const { entry, argv, proof } = prepared;
      seen.runs.push({ pathKey: entry.pathKey, argv, proof });
      const result = { success: true, exitCode: 0, durationMs: 1 };
      return Promise.resolve({ result, stdout: '{"data":{}}', stderr: '' });
    },
  };
});

import type { ServeDeps } from '../deps.js';
import type { SessionPrincipal } from '../sessions.js';
import { sliceWork } from '../unattended-work.js';

describe('a fix of an unattended run', () => {
  it('starts `machine repair` with the code of the finding alone, and needs no passkey', async () => {
    const config = { resources: { machines: { m1: {} } } };
    const deps = { mode: 'container', executor: {}, authorize: () => undefined };
    const work = sliceWork(deps as unknown as ServeDeps, {} as SessionPrincipal, () =>
      Promise.resolve([{ configId: 'c1', teamId: null, config } as never])
    );
    const payload = { scope: { machines: ['m1'] } } as never;
    await work.runChecks(payload);
    seen.runs.length = 0;
    const finding = { code: 'traefik.down', subject: 'm1: traefik' } as unknown as AgenticFinding;
    await work.applyFix({ finding, dataLoss: 'none', machine: 'm1', configId: 'c1' }, payload);

    expect(seen.runs).toEqual([
      {
        pathKey: 'machine repair',
        argv: expect.arrayContaining(['m1', '--code', 'traefik.down']),
        proof: undefined,
      },
    ]);
    expect(seen.runs[0]?.argv).not.toContain('--with-backup');
    expect(seen.runs[0]?.argv).not.toContain('--window-override');
    const entry = getCommand('machine repair');
    if (!entry) throw new Error('machine repair is gone');
    const repair = { ...entry, reversibility: contractReversibility(entry) };
    const params = { code: finding.code };
    expect(approvalOf(repair, { params, repo: 'none' }).tier).toBe('click');
    // Control: with a fix that waits for a backup it would be a run for a person.
    const more = { ...params, 'with-backup': true };
    expect(approvalOf(repair, { params: more, repo: 'none' }).tier).toBe('tap');
  });
});

it('the refusal stands in the command route alone, and no other place that dispatches asks it', () => {
  const dir = join(import.meta.dirname, '..');
  const files = readdirSync(dir).filter((name) => name.endsWith('.ts'));
  const using = (word: RegExp) =>
    files.filter((name) => word.test(readFileSync(join(dir, name), 'utf8')));
  expect(using(/\brefuseUnadmittedServerRun\(/)).toEqual(['approval-watch.ts', 'server.ts']);
  // The three places that start a command: the route, a call of an AI, and an unattended run.
  expect(using(/\bdispatchCommand\(\{/)).toEqual([
    'mcp-call-dispatch.ts',
    'server.ts',
    'unattended-work.ts',
  ]);
});

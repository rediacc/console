/**
 * The local MCP executor answered a command that printed nothing under `-o json` with `data: null`
 * (GR5 of PLAN-sma-guardrails, finding I5). It now answers with the result envelope, one case per
 * command the simulator found silent. Control: a command that printed an envelope keeps its data.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const execMock = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', async (orig) => {
  const actual = await orig<typeof import('node:child_process')>();
  const execFile = Object.assign(vi.fn(), {
    [Symbol.for('nodejs.util.promisify.custom')]: execMock,
  });
  return { ...actual, execFile };
});

const { executeRdcCommand } = await import('../mcp/executor.js');

const options = { defaultTimeoutMs: 1000 } as Parameters<typeof executeRdcCommand>[1];

const SILENT: string[][] = [
  ['repo', 'up', 'shop:test'],
  ['repo', 'down', 'shop:test'],
  ['repo', 'delete', 'shop:test'],
  ['repo', 'migrate', 'shop:test'],
  ['machine', 'add', 'm2'],
  ['setup'],
];

describe('an empty stdout under -o json', () => {
  beforeEach(() => execMock.mockReset());

  for (const argv of SILENT) {
    it(`${argv.join(' ')} answers with the envelope, not null`, async () => {
      execMock.mockResolvedValue({ stdout: '', stderr: '' });
      const result = await executeRdcCommand(argv, options);
      expect(result.success).toBe(true);
      expect(result.data).not.toBeNull();
      expect(result.data).toMatchObject({
        command: `rdc ${argv.join(' ')}`,
        outcome: 'ok',
        exitCode: 0,
      });
      expect(execMock.mock.calls[0][1]).toEqual(expect.arrayContaining(['--output', 'json']));
    });
  }

  it('control: printed JSON keeps its own data', async () => {
    const envelope = {
      success: true,
      command: 'repo list',
      data: [1],
      errors: null,
      warnings: [],
      metrics: { duration_ms: 5 },
    };
    execMock.mockResolvedValue({ stdout: JSON.stringify(envelope), stderr: '' });
    const result = await executeRdcCommand(['repo', 'list'], options);
    expect(result.data).toEqual([1]);
  });
});

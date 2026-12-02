/**
 * `rdc job logs` under a machine-readable `-o` prints the replayed renet events as the envelope's
 * data, one per spool line. The console's job page reads exactly that (useJobStream counts the
 * events as `--since-line` counts lines); before this, the executor's `-o json` stdout carried no
 * envelope at all, only the output text, so a finished job's page showed no log and no steps
 * (bench-eu 2026-11-30). A terminal (`-o table`) keeps the rendered replay.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenetEvent } from '../../services/executor/types.js';

const SPOOL: RenetEvent[] = [
  { type: 'step_start', name: 'fork' },
  { type: 'log', level: 'info', msg: 'cloning the image' },
  { type: 'output', msg: 'forked mail:anim3' },
  { type: 'step_done', name: 'fork', duration_ms: 1200 },
];

const replayJobLogs = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/job-remote.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/executor/job-remote.js')>()),
  connectForJobs: async () => ({ lease: { release: () => undefined } }),
  replayJobLogs,
}));
vi.mock('../../services/jobs/remote-deps.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/jobs/remote-deps.js')>()),
  openTicketStore: () => ({ find: () => undefined }),
}));

const { registerJobCommands } = await import('../job.js');
const { setOutputFormat } = await import('../../utils/errors.js');

let written: string[];

beforeEach(async () => {
  const { initI18n } = await import('../../i18n/index.js');
  await initI18n('en');
  written = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  });
  replayJobLogs.mockReset();
  replayJobLogs.mockImplementation(
    (_conn: unknown, _id: string, options: { onEvent: (e: RenetEvent) => void }) => {
      for (const event of SPOOL) options.onEvent(event);
      return Promise.resolve();
    }
  );
});

afterEach(() => {
  setOutputFormat('table');
  vi.restoreAllMocks();
});

async function run(format: 'json' | 'table'): Promise<string> {
  setOutputFormat(format);
  const program = new Command();
  program.exitOverride();
  registerJobCommands(program);
  await program.parseAsync(['job', 'logs', 'j18ece29efd822569-2ba039a7', '-m', 'hostinger'], {
    from: 'user',
  });
  return written.join('');
}

describe('rdc job logs -o json', () => {
  it('prints every replayed event as the envelope data, in spool order', async () => {
    const out = await run('json');
    const envelope = JSON.parse(out) as { success: boolean; data: RenetEvent[] };
    expect(envelope.success).toBe(true);
    expect(envelope.data).toEqual(SPOOL);
  });

  it('control: a terminal keeps the rendered replay and prints no envelope', async () => {
    const out = await run('table');
    expect(out).not.toContain('"data"');
    expect(replayJobLogs).toHaveBeenCalledTimes(1);
    // The replay's events reach the real renderer: the terminal shows the spool's own lines.
    // (An info log line is not shown on a terminal, only renet's output lines and the steps.)
    expect(out).toContain('forked mail:anim3');
    expect(out).not.toContain('step_start');
  });
});

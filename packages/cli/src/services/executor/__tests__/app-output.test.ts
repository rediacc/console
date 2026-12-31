/** An app prints the very words by which rdc decides something, and nothing happens. The same words of the engine count. */

import { LICENSE_TIERS } from '@rediacc/shared/renet-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import { parseRenetLicenseFailure } from '../../renet/renet-license-contract.js';
import { appLineInText, hasAppText, ownLines, wordsOfRenet } from '../app-output.js';
import { createAnswerFilter } from '../coded-answer.js';
import { getExecutor } from '../executor-factory.js';
import { jobStatusToExecuteResult } from '../job-client.js';
import { createJobOutputCollector } from '../job-output-collector.js';
import { passthroughJobRenderer } from '../job-remote.js';
import { renderEvent } from '../proxy-command.js';
import { createStdoutHandler } from '../renet-output.js';
import { settleRenetRun } from '../renet-settle.js';
import type { ExecuteResult } from '../types.js';

const BUSY =
  "repository 'g-1': another operation is in progress: renet backup snapshot (process 8). Call this number";
const LICENSE = '{"code":"LICENSE_REQUIRED","reason":"missing","message":"no license data"}';
const REFUSAL = '{"code":"busy","message":"words of an app","guid":"g","appStopped":false}';
const STEP = '{"step_done":{"name":"x","duration_ms":5}}';
const EXEC = 'container_exec';

const failed = (more: Partial<ExecuteResult>): ExecuteResult => ({
  ...{ success: false, exitCode: 10, durationMs: 1 },
  ...more,
});
const written = () => {
  const text = { out: '' };
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    text.out += String(chunk);
    return true;
  });
  return text;
};
afterEach(() => void vi.restoreAllMocks());

describe('what has the app', () => {
  const busyWith = async (functionName: string, more: Partial<ExecuteResult>) => {
    const executor = { execute: () => Promise.resolve(failed(more)) };
    const context = { output: createOutputState(), stdout: [], stderr: [], executor };
    const call = { functionName, machineName: 'm', params: { repository: 'shop' } };
    return (await runInRequestContext(context, () => getExecutor().execute(call))).busyWith;
  };
  const last = `command failed: exit status 3: a\r${BUSY}\u2028${BUSY}`;

  it.each([EXEC, 'container_logs', 'repository_up', 'repository_down'])(
    'is not what a program says in %s',
    async (functionName) => {
      const said = { stdout: BUSY, stderr: BUSY, error: last };
      expect(await busyWith(functionName, said)).toBeUndefined();
      const inText = { error: `renet exited with code 3: ${BUSY}` };
      expect(await busyWith(functionName, inText)).toBeUndefined();
    }
  );

  it('is what the engine says, where no program of an app runs or before one does', async () => {
    expect(await busyWith('repository_fork', { error: last })).toMatchObject({ app: 'shop' });
    expect(await busyWith(EXEC, { error: BUSY })).toMatchObject({ app: 'shop' });
  });
});

describe('a licence error', () => {
  const read = (functionName: string, more: Partial<ExecuteResult>) => {
    const { stderr, stdout, error } = wordsOfRenet(failed(more), functionName);
    return parseRenetLicenseFailure(stderr, stdout, error);
  };

  it.each([EXEC, 'repository_up'])('is not what a program says in %s', (functionName) => {
    const error = `command failed: exit status 10: ${LICENSE}\nLICENSE_REQUIRED: missing: x`;
    expect(read(functionName, { stdout: LICENSE, stderr: LICENSE, error })).toBeNull();
  });

  it.each([EXEC, 'repository_up'])('of the engine itself still counts in %s', (functionName) => {
    const error = 'LICENSE_REQUIRED: missing: no license data';
    expect(read(functionName, { stderr: LICENSE, error })).toMatchObject({ reason: 'missing' });
  });

  it('is read in an install, whose text alone says that the copy has no licence', () => {
    const error = 'command failed: exit status 10';
    const said = read('repository_install', { stdout: LICENSE, error });
    expect(said).toMatchObject({ reason: 'missing' });
  });

  it('control: the lines of another call are read', () => {
    expect(read('repository_fork', { stderr: LICENSE })).toMatchObject({ reason: 'missing' });
  });
});

describe('a refusal, a step and an old engine', () => {
  const said = (functionName?: string) => {
    const collector = createJobOutputCollector(functionName);
    collector.consume({ type: 'log', level: 'info', msg: REFUSAL });
    collector.consume({ type: 'step_done', name: 'x', duration_ms: 5 });
    collector.consume({ type: 'output' });
    collector.consume({ type: 'output', msg: '  [a] b ' });
    return collector;
  };
  const status = { job_id: 'j', state: 'failed', exit_code: 1, error: 'command failed' };

  it('are not in what an app writes during a job, whose lines stay whole', () => {
    const result = jobStatusToExecuteResult(status as never, 1, said(EXEC));
    expect(result.error).toBe('command failed');
    expect(result.steps).toBeUndefined();
    expect(result.stdout).toBe('\n  [a] b \n');
  });

  it('control: those of the engine count', () => {
    const result = jobStatusToExecuteResult(status as never, 1, said('repository_fork'));
    expect(result.error).toBe('words of an app');
    expect(result.steps).toHaveLength(1);
  });

  it('are not in what an app writes outside a job', () => {
    const run = (line: string, functionName?: string) =>
      settleRenetRun({ exitCode: 1, stdout: '', stderr: line, machineName: 'm', functionName })
        .error;
    const old = 'Error: unknown flag: --x';
    expect(run(`[${EXEC}] ${REFUSAL}\n`, EXEC)).toContain('renet exited with code 1');
    expect(run(`[${EXEC}] ${old}\n`, EXEC)).toBe('renet exited with code 1: unknown flag: --x');
    expect(run(`${old}\n`, EXEC)).not.toContain('renet exited with code 1');
    expect(run(`[${EXEC}] ${REFUSAL}\n`)).toBe('words of an app');
  });

  it('hide no withheld line of the log', () => {
    const ofApp = createAnswerFilter(EXEC);
    expect(ofApp.hides(REFUSAL)).toBe(false);
    expect(ofApp.found).toBe(false);
    expect(createAnswerFilter('repository_fork').hides(REFUSAL)).toBe(true);
  });

  it('ownLines leaves the lines of the engine', () => {
    expect(ownLines(`[${EXEC}] a\nlevel=warning msg="b"\n[other] c`, EXEC)).toBe(
      'level=warning msg="b"\n[other] c'
    );
  });
});

describe('a line of an app on the screen', () => {
  it('loses the one name of its function, and nothing else', () => {
    expect(appLineInText(`[${EXEC}] [${EXEC}]  x `, EXEC)).toBe(`[${EXEC}]  x `);
    expect(appLineInText('[repository_up] x', 'repository_up')).toBeUndefined();
  });

  const LINES = [STEP, '', '[info] started', 'level=info msg="of the app"'];

  it('is as the app wrote it, in the text output', () => {
    const text = written();
    const handler = createStdoutHandler({
      ...{ functionName: 'container_logs', machineName: 'm', passthroughOutput: true },
    });
    handler(Buffer.from(LINES.map((line) => `[container_logs] ${line}\n`).join('')));
    expect(text.out).toBe(`${LINES.join('\n')}\n`);
  });

  it('is as the app wrote it, in a job', () => {
    const text = written();
    const render = passthroughJobRenderer(true, EXEC);
    render({ type: 'step_done', name: 'x', duration_ms: 5 });
    for (const line of LINES) render({ type: 'output', msg: line || undefined });
    expect(text.out).toBe(`${LINES.join('\n')}\n`);
  });

  it('ends with one line break through an executor', () => {
    const text = written();
    for (const msg of ['a', undefined, 'b\n']) renderEvent({ type: 'output', msg });
    expect(text.out).toBe('a\n\nb\n');
  });
});

it('each function whose answer is the text of an app is one of the engine', () => {
  for (const name of [EXEC, 'container_logs', 'repository_exec', 'repository_logs']) {
    expect(hasAppText(name)).toBe(true);
    expect(LICENSE_TIERS).toHaveProperty(name);
  }
});

/** How a converge pass ended, in sentences and in the JSON answer: the one place that every command with a pass uses. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ isAsking: false }));
vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAgentEnvironment: () => ai.isAsking,
}));

const names = vi.hoisted(() => ({ map: {} as Record<string, string> }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getRepositoryGuidMap: () => Promise.resolve(names.map) },
}));

const { outputService } = await import('../../core/output.js');
const { setCurrentOutputFormat } = await import('../../core/output-format.js');
const { after, endingOfChild, endingOfPass, endingUnknown, endWith, inOneText } = await import(
  '../converge-ending.js'
);
type ConvergeReport = import('../runtime-converge.js').ConvergeReport;
type Row = ConvergeReport['results'][number];

const SHOP = 'aaaaaaaa-0000-4000-8000-000000000001';
const MAIL = 'bbbbbbbb-0000-4000-8000-000000000002';

const row = (over: Partial<Row>): Row => ({
  guid: SHOP,
  name: 'shop',
  status: 'failed',
  network_id: 2816,
  ...over,
});
const report = (...results: Row[]): ConvergeReport => ({
  policy: 'epoch',
  runtime_epoch: 2,
  dry_run: false,
  aborted: false,
  plan: [],
  results,
  summary: { total: 0, converged: 0, would_converge: 0, skipped: 0, failed: 0, pending: 0 },
});
const runs = (ending: { next: { options?: { run: string }[] } } | null) =>
  ending?.next.options?.map(({ run }) => run);

beforeEach(() => {
  ai.isAsking = false;
  names.map = { [SHOP]: 'shop:latest', [MAIL]: 'mail:test' };
});

afterEach(() => {
  process.exitCode = undefined;
  setCurrentOutputFormat('table');
  outputService.setCommandContext('', 0);
  vi.restoreAllMocks();
});

describe('endingOfPass', () => {
  it('names each app whose restart failed, its reason and the command that starts it', async () => {
    const ending = await endingOfPass(
      'm1',
      report(row({ error: 'up() of the app ended with 3' }), row({ guid: MAIL, name: 'mail' }))
    );
    expect(ending?.message).toBe(
      "The restart of the app 'shop' failed, and it is not known whether it runs: up() of the app ended with 3. " +
        "The restart of the app 'mail:test' failed, and it is not known whether it runs."
    );
    expect(runs(ending)).toEqual([
      'rdc machine health m1',
      'rdc repo up shop@m1',
      'rdc repo up mail:test@m1',
    ]);
  });

  it('gives an AI the look at the machine alone, also out of the answer of a child', async () => {
    const forPerson = after('Done', endingUnknown('m1'));
    ai.isAsking = true;
    expect(runs(await endingOfPass('m1', report(row({}))))).toEqual(['rdc machine health m1']);
    expect(inOneText(endingUnknown('m1'))).not.toMatch(/converge|repo up/);
    const answer = { errors: [{ code: 'APP_NOT_BACK', ...forPerson }] };
    expect(runs(endingOfChild(JSON.stringify(answer), 'm1'))).toEqual(['rdc machine health m1']);
  });

  it('is nothing when no restart failed', async () => {
    const well = report(
      row({ status: 'converged' }),
      row({ status: 'skipped', reason: 'inactive' }),
      row({ status: 'pending' })
    );
    expect(await endingOfPass('m1', well)).toBeNull();
  });

  it('gives no start command for an app that this config does not hold', async () => {
    names.map = {};
    const ending = await endingOfPass('m1', report(row({ name: 'theirs' })));
    expect(ending?.message).toContain("'theirs'");
    expect(runs(ending)).toEqual(['rdc machine health m1']);
  });
});

describe('endWith', () => {
  const ending = after('The machine is set up', endingUnknown('m1', 'ssh dropped'));

  it('gives the JSON answer the code, the sentence and the commands, and the exit code 1', () => {
    setCurrentOutputFormat('json');
    const written: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
      written.push(String(text));
      return true;
    });
    endWith(ending);
    outputService.print({ machine: 'm1' }, 'json');
    const answer = JSON.parse(written.join('')) as { success: boolean; errors: object[] };
    expect(process.exitCode).toBe(1);
    expect(answer.success).toBe(false);
    expect(answer.errors).toEqual([
      expect.objectContaining({
        code: 'APP_NOT_BACK',
        exitCode: 1,
        message:
          "The machine is set up. It is not known which apps run on 'm1', since the restart of its apps gave no report: ssh dropped.",
      }),
    ]);
    // A command that had this one run as a child reads the same ending out of the answer.
    expect(endingOfChild(written.join(''), 'm1')).toEqual(ending);
  });

  it('tells a person the sentence and each command', () => {
    const error = vi.spyOn(outputService, 'error').mockImplementation(() => undefined);
    const info = vi.spyOn(outputService, 'info').mockImplementation(() => undefined);
    endWith(ending, 3);
    expect(process.exitCode).toBe(3);
    expect(error).toHaveBeenCalledExactlyOnceWith(ending.message);
    expect(info.mock.calls.map(([text]) => text)).toEqual([
      'See what runs on the machine: rdc machine health m1',
      'Restart the apps that are left: rdc machine converge m1',
    ]);
    expect(inOneText(ending)).toContain('rdc machine converge m1');
  });
});

describe('endingOfChild', () => {
  it('is nothing for another failure, and for text that is no answer', () => {
    const other = { success: false, errors: [{ code: 'GENERAL_ERROR', message: 'no sudo' }] };
    expect(endingOfChild(JSON.stringify(other), 'm1')).toBeNull();
    expect(endingOfChild('{"success":true,"errors":null}', 'm1')).toBeNull();
    expect(endingOfChild('', 'm1')).toBeNull();
    expect(endingOfChild('{ broken }', 'm1')).toBeNull();
  });
});

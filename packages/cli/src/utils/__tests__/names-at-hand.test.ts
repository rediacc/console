/** What a machine says has the names of the config, from the first line of a call on, and an id in data stays an id. */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../ai-asking.js', async (original) => ({
  ...(await original<typeof import('../ai-asking.js')>()),
  isAiAsking: () => false,
}));
vi.mock('../agent-guard.js', async (original) => ({
  ...(await original<typeof import('../agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

import { configService } from '../../services/config/config-resources.js';
import { setCurrentOutputFormat } from '../../services/core/output-format.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../services/core/request-context.js';
import { callFailed } from '../../services/executor/busy.js';
import { routeLogEvent } from '../../services/executor/daemon/client.js';
import { defaultEventRenderer } from '../../services/executor/default-events.js';
import { attachDecorator } from '../../services/executor/executor-factory.js';
import { renderJobEvent, renderJobEventDebug } from '../../services/executor/job-remote.js';
import type { RenetEvent } from '../../services/executor/types.js';
import { machineWords } from '../../services/repo/machine-words.js';
import { renderLocalExecutionFailure } from '../local-execution-failures.js';
import { namesAtHand, prepareNames } from '../names-at-hand.js';

const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const OTHER = '99999999-9999-4999-8999-999999999999';

const configWith = (name: string): RdcConfig =>
  ({
    id: 'c',
    version: 1,
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root' } },
      repositories: {
        [name]: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: SHOP } },
        },
      },
    },
  }) as unknown as RdcConfig;

let shown = { out: '', err: '' };
beforeEach(() => {
  shown = { out: '', err: '' };
  setCurrentOutputFormat('table');
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    shown.out += String(text);
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
    shown.err += String(text);
    return true;
  });
  vi.spyOn(configService, 'getRepositoryGuidMap').mockResolvedValue({ [SHOP]: 'shop:latest' });
});
afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe('a text of the machine', () => {
  it.each([
    [`${SHOP} does not run`, 'shop does not run'],
    [
      `Error: ${SHOP} is busy.\nRun: rdc repo up ${SHOP}`,
      'Error: shop is busy.\nRun: rdc repo up shop',
    ],
    [SHOP, 'shop'],
    [`[stderr] ${SHOP} is gone`, '[stderr] shop is gone'],
  ])('%s', async (text, wanted) => {
    await prepareNames();
    expect(namesAtHand(text)).toBe(wanted);
  });

  it.each([
    `sudo renet repository up --name ${SHOP}`,
    `${WK_DATASTORE_PATH}/repositories/${SHOP}`,
    `${OTHER} does not run`,
    `{"guid":"${SHOP}","message":"${SHOP} is busy"}`,
    `  "guid": "${SHOP}",`,
    `[{"guid":"${SHOP}"}]`,
    `{"message":"The app ${SHOP} is busy"}`,
    `time=now said={"guid":"${SHOP}"}`,
  ])('stays: %s', async (text) => {
    await prepareNames();
    expect(namesAtHand(text)).toBe(text);
  });

  it('stays without a config that can be read', async () => {
    vi.mocked(configService.getRepositoryGuidMap).mockRejectedValue(new Error('locked'));
    await prepareNames();
    expect(namesAtHand(SHOP)).toBe(SHOP);
  });
});

describe('a request', () => {
  const said = (name: string, more: object = {}) =>
    runInRequestContext(
      {
        output: createOutputState(),
        stdout: [],
        stderr: [],
        config: createRequestConfigScope(configWith(name)),
        ...more,
      },
      async () => {
        const before = namesAtHand(SHOP);
        await prepareNames();
        // The other request reads its names in between.
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [before, namesAtHand(`${SHOP} is busy`)];
      }
    );

  it('has the names of its own config, and none before they are read', async () => {
    vi.mocked(configService.getRepositoryGuidMap).mockRestore();
    expect(await Promise.all([said('one'), said('two')])).toEqual([
      [SHOP, 'one is busy'],
      [SHOP, 'two is busy'],
    ]);
  });

  it('of a connection with a limit is told the name of an app that it covers, and the id of another one', async () => {
    vi.mocked(configService.getRepositoryGuidMap).mockRestore();
    const heard = async (machine: string) =>
      (await said('one', { limits: { machines: [machine] } }))[1];
    expect(await heard('m1')).toBe('one is busy');
    expect(await heard('m2')).toBe(`${SHOP} is busy`);
  });
});

describe('a call has the names', () => {
  const log = (level: string): RenetEvent =>
    ({ type: 'log', level, msg: `${SHOP} is ${level}` }) as RenetEvent;

  it('in its live lines, from the first one on', async () => {
    const executor = attachDecorator({
      execute: () => {
        renderJobEvent(log('warning'));
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1 });
      },
    });
    await executor.execute({ functionName: 'f', machineName: 'm1', params: {} });
    expect(shown.err).toBe('  shop is warning\n');
  });

  it('in the lines that the daemon sends, held back or not', async () => {
    await prepareNames();
    const held: string[] = [];
    routeLogEvent(log('error'), (line) => held.push(line), false);
    routeLogEvent(log('info'), (line) => held.push(line), false);
    expect([shown.err, held]).toEqual(['shop is error\n', ['shop is info']]);
  });

  it('in the detail of a step, and not in what an app writes', async () => {
    await prepareNames();
    renderJobEvent({ type: 'step_done', name: 'mount', duration_ms: 5, detail: SHOP });
    expect(shown.out).toContain('shop');
    shown.out = '';
    renderJobEvent({ type: 'output', msg: `${SHOP} is mine` });
    expect(shown.out).toBe(`${SHOP} is mine\n`);
  });

  it('but not under --debug', async () => {
    await prepareNames();
    renderJobEventDebug(log('info'));
    routeLogEvent(log('error'), () => undefined, true);
    expect(shown.err).toBe(`${SHOP} is info\n${SHOP} is error\n`);
  });

  it('in its error, with a tail that no cut has broken an id of', async () => {
    await prepareNames();
    // The cut at 500 signs would go through the id.
    const stderr = `Error: ${SHOP} is busy\nand more\n${'x'.repeat(470)}`;
    renderLocalExecutionFailure({ error: `${SHOP} is busy`, stderr, exitCode: 3 }, 'failed');
    expect(shown.err).toContain('shop is busy');
    expect(shown.err).not.toContain(SHOP.slice(-8));
    expect(process.exitCode).toBe(3);
  });

  it('in its error as data', async () => {
    await prepareNames();
    setCurrentOutputFormat('json');
    const errorGuidance = `rdc repo up ${SHOP}`;
    renderLocalExecutionFailure(
      { error: `${SHOP} is busy`, errorGuidance, data: { guid: SHOP } },
      'failed'
    );
    const { data, errors } = JSON.parse(shown.out);
    expect(data).toEqual({ guid: SHOP });
    expect(errors[0]).toMatchObject({ message: 'shop is busy', guidance: 'rdc repo up shop' });
  });

  it('in the words of a machine that a sentence of rdc takes', async () => {
    await prepareNames();
    expect(machineWords(`${SHOP} is busy`)).toBe('shop is busy');
  });

  it('in an error that a command throws', async () => {
    await prepareNames();
    expect(callFailed({}, `${SHOP} is busy`).message).toBe('shop is busy');
  });
});

describe('the default way of the events', () => {
  it('does not show a coded refusal, nor what repeats it: the command says them', async () => {
    await prepareNames();
    const show = defaultEventRenderer();
    const text = `the takeover of ${SHOP} was cut off, and this is said at length so that a repetition is known. Run: sudo renet`;
    const coded = { code: 'unsettled', message: text, guid: SHOP, appStopped: false };
    show({ type: 'log', level: 'info', msg: JSON.stringify(coded) });
    show({ type: 'log', level: 'error', msg: `Failed: exit status 1: ${text.slice(0, 90)}...` });
    show({ type: 'output', msg: '{"name":"x"}' });
    expect(shown).toEqual({ out: '', err: '' });
    show({
      type: 'log',
      level: 'warning',
      msg: `Autostart is on for ${SHOP}: rdc repo up ${SHOP}`,
    });
    expect(shown.err).toBe('  Autostart is on for shop: rdc repo up shop\n');
  });
});

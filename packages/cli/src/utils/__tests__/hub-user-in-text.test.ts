/** The name of a hub user, which an older renet says in a refusal, comes out of rdc nowhere. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeLogEvent } from '../../services/executor/daemon/client.js';
import { attachDecorator } from '../../services/executor/executor-factory.js';
import { renderJobEvent, renderJobEventDebug } from '../../services/executor/job-remote.js';
import { createQuietStderrPump } from '../../services/executor/stderr-pump.js';
import type { RenetEvent } from '../../services/executor/types.js';
import { withoutHubUser } from '../hub-user-in-text.js';
import { namesAtHand } from '../names-at-hand.js';

vi.mock('../agent-environment.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => false,
}));

const WORDS =
  'network ID 2816 is already in use on this machine (holder: hub-user alice, datastore /mnt/x/hub/alice); refusing to take it over';
const DATA = JSON.stringify({
  holder: { kind: 'hub-user', name: 'alice', datastore: '/mnt/x/hub/alice' },
  code: 'network_id_in_use',
  message: WORDS,
  network_id: 2816,
});

let shown = '';
beforeEach(() => {
  shown = '';
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((text) => {
      shown += String(text);
      return true;
    });
  }
});
afterEach(() => void vi.restoreAllMocks());

describe('a text', () => {
  it.each([
    ['a sentence', WORDS],
    ['a line of JSON', `[relay] ${DATA}`],
    ['JSON in JSON', JSON.stringify({ msg: DATA })],
  ])('%s says that it is a hub user, and not which one', (_what, text) => {
    const said = withoutHubUser(text);
    expect(said).not.toContain('alice');
    expect(said).toContain('hub-user');
    expect(said).toContain('2816');
  });

  it('that is JSON can still be read', () => {
    expect(JSON.parse(withoutHubUser(DATA))).toMatchObject({
      holder: { kind: 'hub-user', name: '', datastore: '' },
      network_id: 2816,
    });
  });

  it.each([
    'network ID 2816 is in use (holder: repo alice, datastore /mnt/x)',
    '{"holder":{"kind":"repo","name":"alice","datastore":"/mnt/x"}}',
    'the hub-user page of alice, datastore none',
  ])('of anything else stays: %s', (text) => {
    expect(withoutHubUser(text)).toBe(text);
  });
});

const event = (type: string) =>
  ({ type, level: 'error', msg: type === 'log' ? DATA : WORDS }) as RenetEvent;
describe('what is shown', () => {
  it.each<[string, () => void]>([
    ['a line of a job', () => renderJobEvent(event('log'))],
    ['the output of a job', () => renderJobEvent(event('output'))],
    ['a line of a job with --debug', () => renderJobEventDebug(event('log'))],
    ['the output of a job with --debug', () => renderJobEventDebug(event('output'))],
    ['a line through the daemon', () => routeLogEvent(event('log'), () => undefined, false)],
    [
      'a line through the daemon with --debug',
      () => routeLogEvent(event('log'), () => undefined, true),
    ],
    [
      'a line of a direct call with --debug',
      () => createQuietStderrPump({ echoAll: true }).write(`${WORDS}\n`),
    ],
    [
      'the last line of a direct call',
      () => {
        const pump = createQuietStderrPump({ echoAll: true });
        pump.write(`time="t" level=error msg="${WORDS}"`);
        pump.flush(true);
      },
    ],
    [
      'a refusal that came in two pieces',
      () => {
        const pump = createQuietStderrPump({ echoAll: true });
        const cut = DATA.indexOf('alice') + 2;
        pump.write(DATA.slice(0, cut));
        pump.write(`${DATA.slice(cut)}\n`);
      },
    ],
    ['a line without an end', () => createQuietStderrPump().write(`Error: ${WORDS}`)],
    ['words at hand', () => void process.stdout.write(namesAtHand(WORDS))],
  ])('%s', (_what, show) => {
    show();
    expect(shown).toContain('hub-user');
    expect(shown).not.toContain('alice');
  });
});

it('the failure that a command gets has no name either', async () => {
  const failed = {
    success: false,
    exitCode: 17,
    durationMs: 1,
    error: WORDS,
    stderr: DATA,
    stdout: DATA,
  };
  const executor = attachDecorator({ execute: () => Promise.resolve(failed) });
  const result = await executor.execute({ functionName: 'f', machineName: 'm1', params: {} });
  expect(JSON.stringify(result)).not.toContain('alice');
  expect(result).toMatchObject({ exitCode: 17, error: expect.stringContaining('hub-user') });
});

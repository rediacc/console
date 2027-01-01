/**
 * How rdc asks for the passkey of a run that a command service carries out: what it sends to the account server (judged by the
 * server's own schema), what the person reads, what the run is then sent with, and the commands for which nobody is asked.
 */

import {
  actionPollVerifier,
  hashedRaiseStep,
  questionDigest,
  type RaiseRelayedRequest,
  RaiseRelayedRequestSchema,
  relayedNotShowable,
  runStepDigest,
  statedDigestMatches,
} from '@rediacc/shared/approval';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RelayedRequestServer } from '../action-request-client.js';
import { askForRun, canBeRelayed, type RelayedAsk } from '../relayed-tap.js';

const RUN = '11111111-2222-4333-8444-555555555555';
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const STEP_KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const config = {
  resources: {
    machines: { 'web-1': { ip: '10.0.0.1', user: 'u', port: 22 } },
    repositories: {
      mail: {
        grand: 'latest',
        placement: { machine: 'web-1' },
        tags: { latest: { repositoryGuid: ID }, trial: { repositoryGuid: OTHER_ID } },
      },
    },
  },
} as unknown as RdcConfig;

const askOf = (
  pathKey: string,
  positionals: Record<string, unknown>,
  over: Partial<RelayedAsk> = {}
): RelayedAsk => {
  const entry = getCommand(pathKey);
  if (!entry) throw new Error(`${pathKey} is not in the contract`);
  return {
    ...{ entry, positionals, params: {}, runRequestId: RUN, stepKey: STEP_KEY, config },
    ...over,
  };
};

/** The account server: it takes what the real schema takes, and then answers these statuses in turn. */
function setUp(statuses: string[]) {
  const raised: RaiseRelayedRequest[] = [];
  const lines: string[] = [];
  const withdraw = vi.fn(async (_id: string, _pollSecret: string) => undefined);
  const read = vi.fn(async () => ({ status: statuses.shift() ?? 'pending' }));
  const server = {
    raise: async (body: RaiseRelayedRequest) => {
      const parsed = RaiseRelayedRequestSchema.safeParse(body);
      if (!parsed.success) throw new Error(`refused: ${parsed.error.message}`);
      expect(await statedDigestMatches(parsed.data.step, parsed.data.stepDigest)).toBe(true);
      expect(relayedNotShowable(getCommand(body.step.pathKey), body.step)).toBeNull();
      raised.push(body);
      const expiresAt = new Date(Date.now() + 600_000).toISOString();
      return {
        request: { id: 'req-1', expiresAt, matchCode: 'K7Q2ZB' },
        approveUrl: 'https://portal.example/approve/req-1',
      };
    },
    read,
    withdraw,
  } as unknown as RelayedRequestServer;
  const deps = {
    server,
    requester: { id: 'device-1', label: 'laptop', deviceLabel: 'laptop' },
    write: (line: string) => lines.push(line),
    sleep: () => Promise.resolve(),
    now: () => Date.now(),
  };
  return { deps, raised, lines, read, withdraw };
}

describe('askForRun', () => {
  it('names the run and the server, shows the link and the code, and hands over the pass after the yes', async () => {
    const { deps, raised, lines, read } = setUp(['pending', 'pending', 'approved']);
    const approved = await askForRun(askOf('repo delete', { ref: 'mail' }), deps);
    expect(raised[0]).toMatchObject({
      runRequestId: RUN,
      summary: { command: 'rdc repo delete mail@web-1', machine: 'web-1', repo: 'mail' },
    });
    expect(raised[0]).not.toHaveProperty('requesterKind');
    expect(lines.join('\n')).toContain('https://portal.example/approve/req-1');
    expect(lines.join('\n')).toContain('K7Q2ZB');
    expect(read).toHaveBeenCalledTimes(3);
    // What is sent is what was read: the digest of these values is the one that was approved.
    expect(approved).toMatchObject({ params: {}, positionals: { ref: 'mail@web-1' } });
    expect(approved.pass.requestId).toBe('req-1');
    expect(approved.pass.pollSecret).toHaveLength(43);
    const { params, positionals } = approved;
    const run = { pathKey: 'repo delete', params, positionals };
    expect(await runStepDigest(run, STEP_KEY)).toBe(raised[0].stepDigest);
  });

  it.each([
    ['a copy', { ref: 'mail:trial' }, 'mail:trial@web-1'],
    ['a server that was named', { ref: 'mail@web-1' }, 'mail@web-1'],
    ['an app that is named by its id', { ref: OTHER_ID }, 'mail:trial@web-1'],
    ['an id with its server', { ref: `${OTHER_ID}@web-1` }, 'mail:trial@web-1'],
  ])('writes the server of %s', async (_what, positionals, ref) => {
    const { deps } = setUp(['approved']);
    const approved = await askForRun(askOf('repo delete', positionals), deps);
    expect(approved.positionals.ref).toBe(ref);
  });

  it('asks for a command on a whole server', async () => {
    const { deps, raised } = setUp(['approved']);
    await askForRun(askOf('machine prune', { name: 'web-1' }), deps);
    expect(raised[0].summary).toMatchObject({ machine: 'web-1', repo: null });
  });

  it('binds the answer to a question to the words of that question, and says --yes', async () => {
    const { deps, raised } = setUp(['approved']);
    const question = 'Delete mail on web-1?';
    const approved = await askForRun(askOf('repo delete', { ref: 'mail' }, { question }), deps);
    const digest = await questionDigest(question);
    expect(raised[0].question).toBe(digest);
    expect(raised[0].summary.command).toContain('--yes');
    expect(approved).toMatchObject({ params: { yes: true }, confirmedQuestion: digest });
  });

  it.each([
    ['declined', 'APPROVAL_DECLINED'],
    ['expired', 'APPROVAL_EXPIRED'],
    // Somebody else has used it: it is no yes for this run.
    ['consumed', 'APPROVAL_NOT_TAKEN'],
  ])('ends the command where the request is %s', async (status, code) => {
    const { deps } = setUp([status]);
    await expect(askForRun(askOf('repo delete', { ref: 'mail' }), deps)).rejects.toMatchObject({
      details: [code, 'request req-1'],
    });
  });

  it.each([
    ['whose question comes too late', 'machine infra push', { machine: 'web-1' }, {}, 'prepares'],
    ['with a text that the page hides', 'repo exec', { ref: 'mail', cmd: 'id' }, {}, '<cmd>'],
    ['that names no server', 'datastore resize', { datastore: 'data' }, {}, 'name the server'],
    [
      'with an id that the config does not know',
      'repo delete',
      { ref: `${RUN}@web-1` },
      {},
      'by its id',
    ],
    [
      'that has no word for a yes',
      'repo gpu grant',
      { ref: 'mail' },
      { question: 'Sure?' },
      'no --yes',
    ],
  ])(
    'asks nobody for a command %s, and says why',
    async (_what, pathKey, positionals, over, words) => {
      const { deps, raised, lines } = setUp(['approved']);
      const asked = askForRun(askOf(pathKey, positionals, over), deps);
      await expect(asked).rejects.toThrow(words);
      await expect(asked).rejects.toMatchObject({ details: ['APPROVAL_NOT_OVER_PROXY'] });
      expect([raised, lines]).toEqual([[], []]);
    }
  );
});

describe('an app that cannot be found in the config', () => {
  const twice = structuredClone(config);
  Object.assign(twice.resources?.repositories ?? {}, {
    shop: { grand: 'latest', tags: { latest: { repositoryGuid: ID } } },
  });
  it.each([
    ['is not in it', 'blog', config, 'repository "blog" is not in this config'],
    ['has no such tag', 'mail:old', config, 'has no tag "old"'],
    ['is there without a server', 'shop', twice, 'has no recorded placement'],
    ['has an id that two entries have', ID, twice, 'More than one entry of this config has the id'],
    ['has an id that none has', RUN, config, 'does not know the id'],
  ])('is refused with the reason of the config where it %s', async (_what, ref, known, words) => {
    const { deps, raised, lines } = setUp(['approved']);
    const asked = askForRun(askOf('repo delete', { ref }, { config: known }), deps);
    await expect(asked).rejects.toThrow(words);
    expect([raised, lines]).toEqual([[], []]);
  });
});

describe('Ctrl-C while the person is waited for', () => {
  const kill = vi.spyOn(process, 'kill');
  const settled = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    kill.mockReset().mockReturnValue(true);
    settled.mockReset();
  });
  afterEach(() => void vi.useRealTimers());

  /** A run whose request stays open until `answer` is called. */
  async function waiting() {
    const made = setUp(['approved']);
    let answer = () => {};
    made.deps.sleep = () => new Promise<void>((resolve) => (answer = resolve));
    const before = process.listenerCount('SIGINT');
    void askForRun(askOf('repo delete', { ref: 'mail' }), made.deps).then(settled, settled);
    await vi.waitFor(() => expect(process.listenerCount('SIGINT')).toBe(before + 1));
    return { ...made, before, answer: () => answer() };
  }

  it('takes the request back with the secret of its raise, and then ends rdc by the signal', async () => {
    const { raised, withdraw } = await waiting();
    process.emit('SIGINT');
    expect(kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    const [id, pollSecret] = withdraw.mock.calls[0];
    expect(id).toBe('req-1');
    expect(await actionPollVerifier(pollSecret)).toBe(raised[0].pollVerifier);
    expect(kill.mock.calls).toEqual([[process.pid, 'SIGINT']]);
  });

  it('waits two seconds at most for an account server that does not answer', async () => {
    const { withdraw } = await waiting();
    withdraw.mockReturnValue(new Promise(() => {}));
    process.emit('SIGINT');
    await vi.advanceTimersByTimeAsync(1_999);
    expect(kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it('ends all the same where the account server refuses', async () => {
    const { withdraw } = await waiting();
    withdraw.mockRejectedValue(new Error('404'));
    process.emit('SIGINT');
    await vi.advanceTimersByTimeAsync(0);
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it('runs nothing on a yes that comes after it, and leaves a second Ctrl-C to the system', async () => {
    const { answer, before, read } = await waiting();
    process.emit('SIGINT');
    expect(process.listenerCount('SIGINT')).toBe(before);
    answer();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
  });

  it("is nobody's business once the person has answered", async () => {
    const { answer, before, withdraw } = await waiting();
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledWith(expect.objectContaining({ pass: expect.anything() }));
    expect(process.listenerCount('SIGINT')).toBe(before);
    expect(withdraw).not.toHaveBeenCalled();
  });
});

describe('an account server of another version', () => {
  const refusedWith = (status: number, code?: string) => {
    const { deps } = setUp([]);
    const raise = () => Promise.reject(Object.assign(new Error('bare'), { status, code }));
    return askForRun(askOf('repo delete', { ref: 'mail' }, { question: 'Sure?' }), {
      ...deps,
      server: { ...deps.server, raise },
    });
  };

  it.each([
    ['knows no such request', 404, undefined],
    ['does not know the question', 400, 'ACTION_REQUEST_INVALID'],
  ])('that %s is named, and that nothing was run', async (_what, status, code) => {
    await expect(refusedWith(status, code)).rejects.toThrow(
      /account server is older than this rdc.*Nothing was run/
    );
  });

  it.each([
    [403, 'APPROVAL_PASSKEY_MISSING'],
    [400, 'ACTION_REQUEST_NOT_SHOWABLE'],
    [429, 'ACTION_REQUEST_PERSON_LIMIT'],
  ])('is not blamed for a refusal of its own: %i %s', async (status, code) => {
    await expect(refusedWith(status, code)).rejects.toThrow('bare');
  });
});

describe('canBeRelayed', () => {
  it('says beforehand what askForRun would refuse', async () => {
    const judge = ({ entry, params, positionals }: RelayedAsk) =>
      canBeRelayed(entry, { params, positionals }, { stepKey: STEP_KEY, config });
    expect(await judge(askOf('repo delete', { ref: 'mail' }))).toBe(true);
    expect(await judge(askOf('repo delete', { ref: 'shop' }))).toBe(false);
    expect(await judge(askOf('repo exec', { ref: 'mail', cmd: 'id' }))).toBe(false);
    expect(await judge(askOf('machine infra set', { machine: 'web-1' }))).toBe(false);
  });

  it('works on hashed values, as the page does', async () => {
    const step = await hashedRaiseStep(
      { pathKey: 'repo exec', params: {}, positionals: { ref: 'mail@web-1', cmd: 'id' } },
      STEP_KEY
    );
    expect(relayedNotShowable(getCommand('repo exec'), step)?.slots).toEqual(['cmd']);
  });
});

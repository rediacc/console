/** The executor sees a run that lacks the passkey it needs, by what its config says and not by what the run is called. */
import { approvalOf } from '@rediacc/shared/auth';
import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contractReversibility } from '../../../config/command-reversibility.js';

const tracked = vi.hoisted(() => vi.fn());
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackEvent: tracked } }));

const { approvalShortfall, refuseUnadmittedServerRun, takesApp, watchApproval } = await import(
  '../approval-watch.js'
);

function commandOf(pathKey: string): ContractCommand {
  const entry = getCommand(pathKey);
  if (!entry) throw new Error(`${pathKey} is no command`);
  // The row of this tree, whichever contract was generated last.
  return { ...entry, reversibility: contractReversibility(entry) };
}

const on = (name: string, state: 'grand' | 'fork' | 'unresolved'): DecisionTarget =>
  ({ machine: 'prod-1', repo: { name, state } }) as DecisionTarget;

const run = (
  pathKey: string,
  ref: string,
  target: DecisionTarget,
  extra: { params?: Record<string, unknown>; approved?: boolean } = {}
) => {
  const entry = commandOf(pathKey);
  return {
    entry,
    params: extra.params ?? {},
    positionals: { [entry.repoPositional ?? 'ref']: ref },
    target,
    proof: { sealed: true, approved: extra.approved ?? false },
  };
};

beforeEach(() => tracked.mockClear());

describe('approvalShortfall', () => {
  it('knows the original behind a name that looks like a copy', () => {
    const hidden = run('repo down', 'shop:latest', on('shop:latest', 'grand'));
    expect(approvalShortfall(hidden)).toEqual({ knownByName: false });
    expect(approvalShortfall(run('repo down', 'shop', on('shop', 'grand')))).toEqual({
      knownByName: true,
    });
    const gone = run('repo down', 'shop:gone', on('shop:gone', 'unresolved'));
    expect(approvalShortfall(gone)).toEqual({ knownByName: false });
  });

  it('control: a real copy lacks nothing, nor does a run that brought the passkey', () => {
    expect(approvalShortfall(run('repo down', 'shop:t', on('shop:t', 'fork')))).toBeUndefined();
    const approved = run('repo down', 'shop', on('shop', 'grand'), { approved: true });
    expect(approvalShortfall(approved)).toBeUndefined();
  });

  it('an option that costs money is seen on a copy too', () => {
    const copy = on('shop:t', 'fork');
    expect(approvalShortfall(run('repo push', 'shop:t', copy))).toBeUndefined();
    const bought = run('repo push', 'shop:t', copy, { params: { provision: 'hetzner' } });
    expect(approvalShortfall(bought)).toEqual({ knownByName: true });
  });
});

describe('watchApproval', () => {
  it('records the command and three flags, and no name of what it acts on', () => {
    const hidden = run('repo down', 'shop:latest', on('shop:latest', 'grand'));
    watchApproval(hidden, { org: undefined, agent: false });
    expect(tracked.mock.calls).toEqual([
      [
        'executor.approval_missing',
        { command: 'repo down', sealed: true, agent: false, knownByName: false },
      ],
    ]);
  });

  it('control: records nothing where nothing is missing', () => {
    const copy = run('repo down', 'shop:t', on('shop:t', 'fork'));
    watchApproval(copy, { org: undefined, agent: false });
    expect(tracked).not.toHaveBeenCalled();
  });
});

describe('refuseUnadmittedServerRun', () => {
  const target = { machine: 'prod-1' } as DecisionTarget;
  const given = (pathKey: string, params: Record<string, unknown>, by?: string) => ({
    entry: commandOf(pathKey),
    params,
    positionals: {},
    target,
    proof: { sealed: true, approved: by === 'passkey', ...(by ? { admittedBy: by } : {}) } as never,
  });
  const refusalOf = (run: Parameters<typeof refuseUnadmittedServerRun>[0], agent = false) => {
    try {
      refuseUnadmittedServerRun(run, agent);
      return undefined;
    } catch (error) {
      return error as { code: string; message: string };
    }
  };

  /** Every run of a served command that takes no app and needs the passkey: alone, and with each option of its own. */
  const runs = CLI_CONTRACT.commands
    .filter((entry) => entry.proxyCapable && !entry.proxyBlockedReason && !takesApp(entry))
    .flatMap(({ pathKey, options, preview }) => {
      const act = preview?.polarity === 'default' ? { [preview.flag]: true } : {};
      return [{}, ...options.map(({ long }) => ({ [long]: true }))]
        .map((extra) => ({ pathKey, params: { ...act, ...extra } }))
        .filter((run) => {
          const by = approvalOf(commandOf(pathKey), { params: run.params, repo: 'none' });
          return by.tier === 'tap' && !by.because.includes('first-login');
        });
    });

  it('refuses each such run of the contract, and lets it go on with every word of the account server', () => {
    const named = new Set(runs.map(({ pathKey }) => pathKey));
    expect(named.size).toBeGreaterThan(20);
    for (const { pathKey, params } of runs) {
      const title = `${pathKey} ${JSON.stringify(params)}`;
      expect(refusalOf(given(pathKey, params))?.code, title).toBe('PASSKEY_REQUIRED');
      for (const by of ['passkey', 'recipe', 'window']) {
        expect(refusalOf(given(pathKey, params, by)), `${title} ${by}`).toBeUndefined();
      }
    }
  });

  it.each([
    ['machine restart-services', { 'include-docker': true }],
    // One app is named, and the Docker daemons of the server are restarted all the same.
    ['machine restart-services', { 'include-docker': true, repo: 'shop' }],
    ['machine converge', {}],
    ['machine repair', { 'with-backup': true }],
    ['machine repair', { 'window-override': true }],
    ['machine setup', {}],
    ['machine setup', { 'no-converge': 'false' }],
    ['config clear', {}],
  ])('%s with %o needs one', (pathKey, params) => {
    expect(refusalOf(given(pathKey, params))?.message).toMatch(
      /acts on a whole server or on the settings.*needs a passkey.*web portal.*without --proxy/
    );
  });

  it.each([
    ['machine restart-services', {}],
    ['machine converge', { 'dry-run': true }],
    ['machine repair', {}],
    ['machine repair', { code: ['disk.high'] }],
    ['machine repair', { 'with-backup': true, 'dry-run': true }],
    ['machine setup', { 'no-converge': true }],
    ['machine prune', { 'dry-run': true }],
    // Its own refusal has words of its own.
    ['machine add', { password: 'given' }],
  ])('control: %s with %o goes on without', (pathKey, params) => {
    expect(refusalOf(given(pathKey, params))).toBeUndefined();
  });

  it.each([
    ['repo down', {}],
    ['repo up', { all: true }],
    ['repo policy set', {}],
    ['backup restore', {}],
  ])('leaves %s with %o to the policy, with its slot for an app empty too', (pathKey, params) => {
    expect(refusalOf(given(pathKey, params))).toBeUndefined();
  });

  it('refuses a run in clear, which no word of the account server can name', () => {
    const run = given('machine converge', {});
    const proof = { sealed: false, approved: false };
    expect(refusalOf({ ...run, proof })?.code).toBe('PERMISSION_DENIED');
  });

  it.each(['passkey', 'recipe', 'window'])(
    'counts no word %s for a run that calls itself the one of an agent',
    (by) => {
      const run = given('machine converge', {}, by);
      expect(refusalOf(run, true)?.code).toBe('PERMISSION_DENIED');
      expect(refusalOf(run)).toBeUndefined();
    }
  );

  it('says that a passkey would do to a person alone', () => {
    expect(refusalOf(given('machine converge', {}), true)?.code).toBe('PERMISSION_DENIED');
  });
});

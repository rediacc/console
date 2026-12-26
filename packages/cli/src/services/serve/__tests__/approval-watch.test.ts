/** The executor sees a run that lacks the passkey it needs, by what its config says and not by what the run is called. */
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contractReversibility } from '../../../config/command-reversibility.js';

const tracked = vi.hoisted(() => vi.fn());
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackEvent: tracked } }));

const { approvalShortfall, watchApproval } = await import('../approval-watch.js');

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

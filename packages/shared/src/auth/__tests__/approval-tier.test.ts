/** The one rule for click or passkey, on rows of its own. That every command follows it stands beside the signed table. */
import { describe, expect, it } from 'vitest';
import { getCommand } from '../../cli-contract/index.js';
import type { ContractCommand, ContractReversibility } from '../../cli-contract/types.js';
import { approvalOf, type RunFacts, satisfies, type TierEntry } from '../approval-tier.js';

const rowOf = (over: Partial<NonNullable<TierEntry['reversibility']>> = {}) => ({
  class: 'U' as const,
  touches: 'target' as const,
  needsRecoveryPoint: false,
  aiAccess: 'tool' as const,
  permitKind: { grand: 'tap', fork: 'click' } as ContractReversibility['permitKind'],
  ...over,
});
const entry = (over: Partial<TierEntry> = {}): TierEntry => ({
  severity: 'destructive',
  options: [],
  reversibility: rowOf(),
  ...over,
});
const run = (over: Partial<RunFacts> = {}): RunFacts => ({ params: {}, repo: 'grand', ...over });

describe('approvalOf', () => {
  it('an original, a repository nobody can tell and none at all take the stricter tier, a copy its own', () => {
    const tiers = (['grand', 'unknown', 'none', 'fork'] as const).map(
      (repo) => approvalOf(entry(), run({ repo })).tier
    );
    expect(tiers).toEqual(['tap', 'tap', 'tap', 'click']);
  });

  it('a command without a row asks for the passkey', () => {
    expect(approvalOf(entry({ reversibility: undefined }), run())).toMatchObject({
      tier: 'tap',
      because: ['no-row'],
    });
  });

  it('a preview asks nothing, and a run that only looks like one does', () => {
    const previewed = entry({ preview: { flag: 'dry-run', polarity: 'opt-in' } as never });
    expect(approvalOf(previewed, run({ params: { 'dry-run': true } })).tier).toBe('none');
    expect(approvalOf(previewed, run({ params: { 'dry-run': false } })).tier).toBe('tap');
    expect(approvalOf(previewed, run()).tier).toBe('tap');
  });

  it('a login with a password asks for the passkey, in a preview too', () => {
    const add = entry({
      severity: 'caution',
      options: [{ long: 'password', sensitive: true }] as never,
      preview: { flag: 'dry-run', polarity: 'opt-in' } as never,
      reversibility: rowOf({
        touches: 'machine',
        permitKind: {
          grand: 'click',
          fork: 'click',
          when: { condition: 'first-login', tier: 'tap' },
        },
      }),
    });
    expect(approvalOf(add, run({ repo: 'none' })).tier).toBe('click');
    const password = { password: 'given' };
    expect(approvalOf(add, run({ repo: 'none', params: password }))).toMatchObject({
      tier: 'tap',
      because: ['first-login'],
    });
    expect(approvalOf(add, run({ params: { ...password, 'dry-run': true } })).tier).toBe('tap');
  });

  it('a condition only one place can see counts where it is given', () => {
    const push = entry({
      reversibility: rowOf({
        permitKind: {
          grand: 'click',
          fork: 'none',
          when: { condition: 'overwrites-grand', tier: 'tap' },
        },
      }),
    });
    expect(approvalOf(push, run()).tier).toBe('click');
    expect(approvalOf(push, run({ holds: new Set(['overwrites-grand']) })).tier).toBe('tap');
  });

  it('an option raises the level and never lowers it, on a copy too', () => {
    const level = (tier: 'click' | 'tap') => ({
      options: ['provision'],
      class: 'X' as const,
      severity: 'destructive' as const,
      permitKind: { grand: tier, fork: tier },
    });
    const free = rowOf({ class: 'R', permitKind: { grand: 'none', fork: 'none' } });
    const migrate = entry({
      severity: 'caution',
      reversibility: { ...free, optionLevels: [level('tap')] },
    });
    const bought = run({ repo: 'fork', params: { provision: 'hetzner' } });
    expect(approvalOf(migrate, bought)).toEqual({
      tier: 'tap',
      class: 'X',
      severity: 'destructive',
      because: ['row', '--provision'],
    });
    for (const off of [undefined, null, false, '', []]) {
      expect(approvalOf(migrate, run({ params: { provision: off } })).tier).toBe('none');
    }
    const strict = entry({ reversibility: { ...rowOf(), optionLevels: [level('click')] } });
    expect(approvalOf(strict, run({ params: { provision: true } })).tier).toBe('tap');
  });
});

it('a level can hold for every run that leaves a switch out, and only a plain yes keeps it off', () => {
  const setup = entry({
    severity: 'caution',
    reversibility: {
      ...rowOf({ class: 'U', permitKind: { grand: 'click', fork: 'click' } }),
      optionLevels: [
        {
          options: ['no-converge'],
          unless: true,
          class: 'U',
          severity: 'caution',
          permitKind: { grand: 'tap', fork: 'tap' },
        },
      ],
    },
  });
  for (const off of [undefined, null, false, '', 'false', 'true', 1]) {
    expect(approvalOf(setup, run({ params: { 'no-converge': off } }))).toMatchObject({
      tier: 'tap',
      because: ['row', 'without --no-converge'],
    });
  }
  expect(approvalOf(setup, run({ params: { 'no-converge': true } })).tier).toBe('click');
});

it('a proof is enough when it is at least as strong', () => {
  expect(satisfies('tap', 'click')).toBe(true);
  expect(satisfies('click', 'click')).toBe(true);
  expect(satisfies('click', 'tap')).toBe(false);
  expect(satisfies('none', 'click')).toBe(false);
});

describe('the answer to a secret question of an app', () => {
  const entry = getCommand('blueprint install') as ContractCommand;
  const tierOf = (params: Record<string, unknown>) => approvalOf(entry, { params, repo: 'none' });

  it('asks for the passkey, a masked one too, and an install without one takes a click', () => {
    expect(tierOf({ machine: 'web1', 'answer-title': 'x' }).tier).toBe('click');
    expect(tierOf({ machine: 'web1', 'secret-smtp': '' }).tier).toBe('click');
    expect(tierOf({ machine: 'web1', 'secret-smtp': '***' })).toMatchObject({
      tier: 'tap',
      because: expect.arrayContaining(['secret-answer']),
    });
  });
});

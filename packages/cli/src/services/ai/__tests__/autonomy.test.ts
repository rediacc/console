/**
 * The autonomy gate (AI3 of agent/plans/PLAN-console-ai-assistant.md): which calls `decide()`
 * allowed still wait for the user, per mode and risk; a disabled mode read as Ask; exact-only
 * chat allow rules.
 */

import { targetsGrand } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import {
  AI_HOLD_ASK,
  AI_HOLD_DESTRUCTIVE,
  AI_HOLD_GRAND,
  AI_HOLD_JUDGE,
  AiConversationStore,
  autonomyHold,
  DEFAULT_AI_MODE,
  effectiveMode,
  riskOf,
} from '../autonomy.js';

const principal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner' as const,
};

const MODES = ['ask', 'auto', 'skip'] as const;

const hold = (
  mode: (typeof MODES)[number],
  risk: Parameters<typeof autonomyHold>[0]['risk'],
  extra: { allowed?: boolean; judge?: () => Promise<boolean> } = {}
) => autonomyHold({ mode, risk, pathKey: 'repo up', allowed: false, ...extra });

describe('riskOf', () => {
  const fork: DecisionTarget = { repo: { name: 'shop', state: 'fork' }, isOpsVm: false };
  const grand: DecisionTarget = { repo: { name: 'shop', state: 'grand' }, isOpsVm: false };
  const unresolved: DecisionTarget = {
    repo: { name: 'shop', state: 'unresolved' },
    isOpsVm: false,
  };
  const opsGrand: DecisionTarget = { ...grand, isOpsVm: true };

  it('reads severity, preview and the grand target', () => {
    expect(riskOf({ severity: 'none', preview: false, target: grand })).toBe('safe');
    expect(riskOf({ severity: 'destructive', preview: true, target: fork })).toBe('safe');
    expect(riskOf({ severity: 'caution', preview: false, target: fork })).toBe('caution');
    expect(riskOf({ severity: 'destructive', preview: false, target: fork })).toBe('destructive');
    expect(riskOf({ severity: 'caution', preview: false, target: grand })).toBe('grand');
    expect(riskOf({ severity: 'caution', preview: false, target: unresolved })).toBe('grand');
    expect(riskOf({ severity: 'caution', preview: false, target: opsGrand })).toBe('caution');
  });

  it('reads a fork of the grand as safe: it never changes the grand (operator ruling 2026-11-30)', () => {
    for (const target of [grand, unresolved, fork]) {
      for (const severity of ['caution', 'destructive'] as const) {
        expect(riskOf({ severity, preview: false, target, readsGrandOnly: true, params: {} })).toBe(
          'safe'
        );
      }
    }
    // Control: a destructive fork-target call without the flag stays destructive.
    expect(riskOf({ severity: 'destructive', preview: false, target: fork })).toBe('destructive');
    // Control: the same call without the contract flag is still held as a grand change.
    expect(riskOf({ severity: 'caution', preview: false, target: grand })).toBe('grand');
  });

  // The executor's own path: run.ts feeds the contract entry's severity and readsGrandOnly to riskOf, and
  // the approval surface reads targetsGrand on the same entry (operator ruling ASKED:2026-12-14T08:59Z).
  const executorRisk = (
    pathKey: string,
    target: DecisionTarget,
    params: Record<string, unknown> = {}
  ) => {
    const entry = getCommand(pathKey);
    if (!entry) throw new Error(`no contract entry ${pathKey}`);
    const refPositional = entry.positionals.find((p) => p.kind === 'repo-ref')?.name ?? 'repo';
    return {
      risk: riskOf({
        severity: entry.severity,
        preview: false,
        target,
        readsGrandOnly: entry.readsGrandOnly === true,
        params,
      }),
      grand: targetsGrand(entry, { params, positionals: { [refPositional]: 'shop' } }),
    };
  };

  it('asks no passkey for a snapshot or a fork of a live repo through the executor path', () => {
    for (const target of [grand, unresolved]) {
      for (const pathKey of ['backup snapshot', 'repo fork']) {
        expect(executorRisk(pathKey, target).risk).toBe('safe');
      }
    }
    expect(executorRisk('backup snapshot', grand).grand).toBe(false);
  });

  it('asks a passkey for a cold or identity-changing snapshot of a live repo: it changes that repo', () => {
    for (const target of [grand, unresolved]) {
      for (const params of [{ cold: true }, { 'accept-identity-change': true }]) {
        const run = executorRisk('backup snapshot', target, params);
        expect(run.risk, JSON.stringify(params)).toBe('grand');
        expect(run.grand, JSON.stringify(params)).toBe(true);
      }
    }
    // A doubtful value counts as given, so it fails closed.
    expect(executorRisk('backup snapshot', grand, { cold: 'false' }).risk).toBe('grand');
    // Control: a plain (hot) snapshot of a live repo stays safe, per the ruling.
    for (const params of [{}, { cold: false }, { 'dry-run': false }]) {
      expect(executorRisk('backup snapshot', grand, params).risk).toBe('safe');
      expect(executorRisk('backup snapshot', grand, params).grand).toBe(false);
    }
    // Control: the immutable fork of a live repo stays safe.
    expect(executorRisk('repo fork', grand, { immutable: true, tag: 'snap' }).risk).toBe('safe');
    expect(executorRisk('repo fork', grand, { immutable: true, tag: 'snap' }).grand).toBe(false);
    // Control: a cold snapshot of a fork is no grand change.
    expect(executorRisk('backup snapshot', fork, { cold: true }).risk).toBe('caution');
  });

  it('fails closed when a readsGrandOnly call carries no params to read', () => {
    expect(
      riskOf({ severity: 'caution', preview: false, target: grand, readsGrandOnly: true })
    ).toBe('grand');
  });

  it('still asks a passkey for each live-repo change through the executor path', () => {
    const live = [
      'repo up',
      'repo migrate',
      'repo promote',
      'repo route switch',
      'backup restore',
      'repo delete',
    ];
    for (const pathKey of live) {
      if (!getCommand(pathKey)) throw new Error(`no contract entry ${pathKey}`);
      expect(executorRisk(pathKey, grand).risk, pathKey).toBe('grand');
    }
  });
});

describe('autonomyHold', () => {
  it('runs a read in every mode', async () => {
    for (const mode of MODES) expect(await hold(mode, 'safe')).toBeNull();
  });

  it('holds a grand target in every mode, Skip and an allowance included', async () => {
    for (const mode of MODES) {
      expect(await hold(mode, 'grand', { allowed: true, judge: async () => true })).toMatchObject({
        code: AI_HOLD_GRAND,
      });
    }
  });

  it('holds a destructive command in Skip mode too', async () => {
    for (const mode of MODES) {
      expect(await hold(mode, 'destructive', { allowed: true })).toMatchObject({
        code: AI_HOLD_DESTRUCTIVE,
      });
    }
  });

  it('holds a caution command in Ask, runs it in Skip, and asks the judge in Auto', async () => {
    expect(await hold('ask', 'caution')).toMatchObject({ code: AI_HOLD_ASK });
    expect(await hold('skip', 'caution')).toBeNull();
    expect(await hold('auto', 'caution', { judge: async () => true })).toBeNull();
    expect(await hold('auto', 'caution', { judge: async () => false })).toMatchObject({
      code: AI_HOLD_JUDGE,
    });
    expect(await hold('auto', 'caution')).toMatchObject({ code: AI_HOLD_JUDGE });
  });

  it('never asks the judge outside Auto mode', async () => {
    let asked = 0;
    const judge = () => {
      asked += 1;
      return Promise.resolve(true);
    };
    await hold('ask', 'caution', { judge });
    await hold('skip', 'caution', { judge });
    await hold('auto', 'destructive', { judge });
    expect(asked).toBe(0);
  });

  it('lets an allowance run a caution command in Ask mode', async () => {
    expect(await hold('ask', 'caution', { allowed: true })).toBeNull();
  });
});

describe('effectiveMode', () => {
  it('reads a disabled mode as Ask and leaves the rest', () => {
    expect(effectiveMode('skip', ['skip'])).toBe('ask');
    expect(effectiveMode('auto', ['auto', 'skip'])).toBe('ask');
    expect(effectiveMode('auto', ['skip'])).toBe('auto');
    expect(effectiveMode('ask', ['auto', 'skip'])).toBe('ask');
  });
});

describe('AiConversationStore', () => {
  it('starts every conversation in Ask, and keeps modes per principal and conversation', () => {
    const store = new AiConversationStore();
    expect(DEFAULT_AI_MODE).toBe('ask');
    store.set(principal, 'conv-1', 'skip');
    expect(store.get(principal, 'conv-1')).toBe('skip');
    expect(store.get(principal, 'conv-2')).toBe('ask');
    expect(store.get({ ...principal, userId: 'user-other' }, 'conv-1')).toBe('ask');
  });

  it('matches a one-repo allowance on the same command and repo only', () => {
    const store = new AiConversationStore();
    store.allow(principal, 'conv-1', { pathKey: 'repo up', repos: ['shop:trial'] });
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'shop:trial' })).toBe(
      true
    );
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'shop:other' })).toBe(
      false
    );
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: null })).toBe(false);
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo down', repo: 'shop:trial' })).toBe(
      false
    );
    expect(store.allows(principal, 'conv-2', { pathKey: 'repo up', repo: 'shop:trial' })).toBe(
      false
    );
    expect(
      store.allows({ ...principal, userId: 'user-other' }, 'conv-1', {
        pathKey: 'repo up',
        repo: 'shop:trial',
      })
    ).toBe(false);
  });

  it('matches a several-repos allowance on each repo it names and holds every other', () => {
    const store = new AiConversationStore();
    const several = store.allow(principal, 'conv-1', {
      pathKey: 'repo up',
      repos: ['shop:b', 'shop:a', 'shop:a'],
    });
    expect(several.repos).toEqual(['shop:a', 'shop:b']);
    for (const repo of ['shop:a', 'shop:b']) {
      expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo })).toBe(true);
    }
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'shop:c' })).toBe(false);
    // The same set in another order is the same allowance.
    expect(
      store.allow(principal, 'conv-1', { pathKey: 'repo up', repos: ['shop:b', 'shop:a'] }).id
    ).toBe(several.id);
  });

  it('matches an all-repos allowance on the same command, any repo', () => {
    const store = new AiConversationStore();
    const all = store.allow(principal, 'conv-1', { pathKey: 'repo up', repos: '*' });
    expect(all).toMatchObject({ repos: '*' });
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'mail:t1' })).toBe(true);
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo up', repo: null })).toBe(true);
    expect(store.allows(principal, 'conv-1', { pathKey: 'repo down', repo: 'mail:t1' })).toBe(
      false
    );
  });

  it('restores the allowances the account keeps into a fresh store, replacing what it held', () => {
    const before = new AiConversationStore();
    const kept = before.allow(principal, 'conv-1', { pathKey: 'repo up', repos: ['shop:a'] });
    // An executor restart: a fresh store holds nothing until the next turn hands the list in.
    const after = new AiConversationStore();
    expect(after.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'shop:a' })).toBe(false);
    after.allow(principal, 'conv-1', { pathKey: 'repo down', repos: '*' });
    after.restoreAllowances(principal, 'conv-1', [kept]);
    expect(after.allows(principal, 'conv-1', { pathKey: 'repo up', repo: 'shop:a' })).toBe(true);
    expect(after.allows(principal, 'conv-1', { pathKey: 'repo down', repo: 'shop:a' })).toBe(false);
    expect(after.approvals(principal, 'conv-1').allowances).toEqual([kept]);
  });

  it('lists approvals and allowances, keeps an equal allowance once, and revokes by id', () => {
    const store = new AiConversationStore(() => new Date('2026-11-30T12:00:00Z'));
    const rule = { pathKey: 'repo up', repos: ['shop:trial'] };
    const first = store.allow(principal, 'conv-1', rule);
    expect(store.allow(principal, 'conv-1', rule).id).toBe(first.id);
    store.recordApproved(principal, 'conv-1', {
      toolCallId: 'c1',
      pathKey: 'repo up',
      repo: 'shop:trial',
      allowanceId: first.id,
    });
    expect(store.approvals(principal, 'conv-1')).toEqual({
      approved: [
        {
          toolCallId: 'c1',
          pathKey: 'repo up',
          repo: 'shop:trial',
          allowanceId: first.id,
          approvedAt: '2026-11-30T12:00:00.000Z',
        },
      ],
      allowances: [{ ...rule, id: first.id, createdAt: '2026-11-30T12:00:00.000Z' }],
    });
    const call = { pathKey: 'repo up', repo: 'shop:trial' };
    expect(store.revoke(principal, 'conv-1', 'nope')).toBe(false);
    expect(store.revoke(principal, 'conv-1', first.id)).toBe(true);
    expect(store.allows(principal, 'conv-1', call)).toBe(false);
    expect(store.approvals(principal, 'conv-1').allowances).toEqual([]);
    expect(store.approvals(principal, 'conv-1').approved).toHaveLength(1);
  });

  it('keeps the newest allowance at the cap by dropping the oldest', () => {
    const store = new AiConversationStore();
    const rule = (n: number) => ({ pathKey: 'repo up', repos: [`shop:${n}`] });
    const call = (n: number) => ({ pathKey: 'repo up', repo: `shop:${n}` });
    for (let n = 0; n < 50; n += 1) store.allow(principal, 'conv-1', rule(n));
    store.allow(principal, 'conv-1', rule(50));
    expect(store.allows(principal, 'conv-1', call(50))).toBe(true);
    expect(store.allows(principal, 'conv-1', call(0))).toBe(false);
    expect(store.allows(principal, 'conv-1', call(1))).toBe(true);
  });
});

/**
 * The fix holds (FX1 of agent/plans/PLAN-ai-security-fixes-mobile.md, Design G3 and H4):
 * `AI_HOLD_DATA_LOSS` clears only on an answered data-loss card plus a team admin's approval of the
 * plan, `AI_HOLD_TEAM_ADMIN` only on that approval; no mode, allowance, grant or unattended window
 * clears either.
 */

import {
  type FixPlan,
  type FixRunContext,
  type FixStep,
  fixStepDigest,
  planHash,
} from '@rediacc/shared/advisory';
import type { AiApprovalCommand, AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import {
  AI_HOLD_DATA_LOSS,
  AI_HOLD_DESTRUCTIVE,
  AI_HOLD_TEAM_ADMIN,
  AiConversationStore,
  autonomyHold,
  fixHoldState,
  UNGRANTABLE_HOLDS,
} from '../autonomy.js';

/** The step key of the turn's slice (AP17): the plan and the call are matched under it. */
const KEY = { configId: 'cfg-1', configKeyVersion: 1, key: new Uint8Array(32).fill(3) };

/** A plan step's command part: narrow enough to build a plan step, wide enough to be an approval command. */
type StepCommand = Pick<FixStep, 'pathKey' | 'params' | 'positionals'>;

const FORK: StepCommand = {
  pathKey: 'repo fork',
  params: { tag: 'fix-rdc-2026-0001', up: true },
  positionals: { ref: 'shop' },
};
const MERGE: StepCommand = {
  pathKey: 'repo merge',
  params: { from: 'shop' },
  positionals: { ref: 'shop:fix-rdc-2026-0001' },
};
const PROMOTE: StepCommand = {
  pathKey: 'repo promote',
  params: {},
  positionals: { ref: 'shop:fix-rdc-2026-0001' },
};

const plan: FixPlan = {
  advisoryId: 'RDC-2026-0001',
  revision: 1,
  strategy: 'S3b',
  repos: ['shop'],
  coverage: 'strategy-repo',
  steps: [
    { ...FORK, repo: 'shop', dataLoss: 'none' },
    { ...MERGE, repo: 'shop', dataLoss: 'possible' },
    { ...PROMOTE, repo: 'shop', dataLoss: 'certain' },
  ],
};

async function context(over: Partial<FixRunContext> = {}): Promise<FixRunContext> {
  const hash = await planHash(plan, KEY);
  return {
    caseId: 'case-1',
    plan,
    planHash: hash,
    dataLossAnswered: [],
    approval: {
      approvalId: 'appr-1',
      planHash: hash,
      coverage: 'strategy-repo',
      decidedBy: { userId: 'u-admin', name: 'Ada', role: 'team_admin' },
      decidedAt: '2026-12-01T15:00:00.000Z',
      attested: true,
    },
    ...over,
  };
}

const MODES = ['ask', 'auto', 'skip'] as const;

async function holdOf(
  fix: FixRunContext,
  command: AiApprovalCommand,
  risk: AiApprovalRisk,
  extra: { mode?: (typeof MODES)[number]; allowed?: boolean } = {}
) {
  return autonomyHold({
    mode: extra.mode ?? 'skip',
    risk,
    pathKey: command.pathKey,
    allowed: extra.allowed ?? false,
    judge: () => Promise.resolve(true),
    fix: await fixHoldState(fix, { command, risk }, KEY),
  });
}

describe('AI_HOLD_DATA_LOSS', () => {
  it('holds repo promote in Skip mode, with or without a plan approval, until its card is answered', async () => {
    const unapproved = await context({ approval: null });
    expect((await holdOf(unapproved, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
    for (const mode of MODES) {
      expect((await holdOf(await context(), PROMOTE, 'grand', { mode }))?.code, mode).toBe(
        AI_HOLD_DATA_LOSS
      );
    }
  });

  it('a * allowance never clears a data-loss hold, in any mode', async () => {
    const store = new AiConversationStore();
    const principal = {
      orgId: 'org-1',
      teamId: null,
      userId: 'u-member',
      userEmail: 'm@example.com',
      orgRole: 'member' as const,
    };
    store.allow(principal, 'conv-1', { pathKey: 'repo merge', repos: '*' });
    const allowed = store.allows(principal, 'conv-1', { pathKey: 'repo merge', repo: 'shop' });
    expect(allowed).toBe(true);
    for (const mode of MODES) {
      const hold = await holdOf(await context(), MERGE, 'caution', { mode, allowed });
      expect(hold?.code, mode).toBe(AI_HOLD_DATA_LOSS);
    }
  });

  it('a step the plan lists twice takes the higher data loss, whichever comes first', async () => {
    const twice: FixPlan = {
      ...plan,
      steps: [
        { ...MERGE, repo: 'shop', dataLoss: 'none' },
        { ...MERGE, repo: 'shop', dataLoss: 'certain' },
      ],
    };
    const hash = await planHash(twice, KEY);
    const fix = await context({
      plan: twice,
      planHash: hash,
      approval: { ...(await context()).approval!, planHash: hash },
    });
    const state = await fixHoldState(fix, { command: MERGE, risk: 'caution' }, KEY);
    expect(state.dataLoss).toBe('certain');
    expect((await holdOf(fix, MERGE, 'caution', { mode: 'ask' }))?.code).toBe(AI_HOLD_DATA_LOSS);
  });

  it('clears on the answered card plus the approval, and only for that step', async () => {
    const fix = await context({ dataLossAnswered: [await fixStepDigest(MERGE, KEY)] });
    expect(await holdOf(fix, MERGE, 'caution', { mode: 'ask' })).toBeNull();
    expect((await holdOf(fix, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_DATA_LOSS);
  });

  it('an answered card without an approval still waits for the team admin', async () => {
    const fix = await context({
      approval: null,
      dataLossAnswered: [await fixStepDigest(PROMOTE, KEY)],
    });
    expect((await holdOf(fix, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
  });

  it('holds an off-plan destructive call even on a non-grand fork, whatever the mode', async () => {
    const fix = await context();
    const del: AiApprovalCommand = {
      pathKey: 'repo delete',
      params: {},
      positionals: { ref: 'shop:old' },
    };
    for (const mode of MODES) {
      expect((await holdOf(fix, del, 'destructive', { mode }))?.code, mode).toBe(
        AI_HOLD_TEAM_ADMIN
      );
    }
  });
});

describe('AI_HOLD_TEAM_ADMIN', () => {
  it('clears nothing on an unattested, foreign-hash or changed-plan approval', async () => {
    const answered = [await fixStepDigest(PROMOTE, KEY)];
    const base = await context({ dataLossAnswered: answered });
    const approval = base.approval;
    if (!approval) throw new Error('fixture approval missing');
    const foreign = await context({
      dataLossAnswered: answered,
      approval: { ...approval, planHash: 'f'.repeat(64) },
    });
    expect((await holdOf(foreign, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
    // The plan changed after the approval: the recomputed hash no longer matches.
    const changed: FixRunContext = { ...base, plan: { ...plan, strategy: 'S3' } };
    expect((await holdOf(changed, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
    // An approval the worker did not attest does not parse; read as one, it clears nothing.
    const unattested = {
      ...base,
      approval: { ...approval, attested: false },
    } as unknown as FixRunContext;
    expect((await holdOf(unattested, PROMOTE, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
    // Control: the same context with the matching attested approval runs.
    expect(await holdOf(base, PROMOTE, 'grand')).toBeNull();
  });

  it('a non-data-loss plan step runs on the approval; without one the usual hold applies', async () => {
    expect(await holdOf(await context(), FORK, 'safe', { mode: 'ask' })).toBeNull();
    const unapproved = await context({ approval: null });
    expect(await holdOf(unapproved, FORK, 'safe', { mode: 'ask' })).toBeNull();
    const up: AiApprovalCommand = { pathKey: 'repo up', params: {}, positionals: { ref: 'shop' } };
    expect((await holdOf(unapproved, up, 'grand'))?.code).toBe(AI_HOLD_TEAM_ADMIN);
  });

  it('control: outside a fix conversation a destructive call takes the usual grantable hold', async () => {
    const hold = await autonomyHold({
      mode: 'skip',
      risk: 'destructive',
      pathKey: 'repo promote',
      allowed: true,
    });
    expect(hold?.code).toBe(AI_HOLD_DESTRUCTIVE);
    expect(UNGRANTABLE_HOLDS.has(AI_HOLD_DESTRUCTIVE)).toBe(false);
    expect(UNGRANTABLE_HOLDS.has(AI_HOLD_DATA_LOSS)).toBe(true);
    expect(UNGRANTABLE_HOLDS.has(AI_HOLD_TEAM_ADMIN)).toBe(true);
  });
});

describe('fix holds without a step key (AP17)', () => {
  it('a turn whose slice carries no step key matches no plan step and clears nothing', async () => {
    const fix = await context({ dataLossAnswered: [await fixStepDigest(PROMOTE, KEY)] });
    const state = await fixHoldState(fix, { command: PROMOTE, risk: 'grand' }, undefined);
    expect(state.planApproved).toBe(false);
    expect(state.dataLossAnswered).toBe(false);
    expect(state.teamAdminRequired).toBe(true);
  });

  it('a plan hashed under another key clears nothing', async () => {
    const other = { ...KEY, key: new Uint8Array(32).fill(4) };
    const state = await fixHoldState(await context(), { command: MERGE, risk: 'caution' }, other);
    expect(state.planApproved).toBe(false);
  });
});

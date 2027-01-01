/**
 * The turn budget (GR6 of PLAN-sma-guardrails, Design 8), driven through `runAiTool` with a
 * recording runner, so a held call is proven to have dispatched nothing.
 *
 * Covered: eight distinct restarts in one turn run five and then ask; a fourth repo in one turn
 * asks; a fourth read-write shell command asks; a second machine changed asks; the next turn starts a
 * fresh budget; reads spend nothing. Control: an org setting above four times a default is clamped
 * to four times, a lower one is kept, and a malformed one keeps the default. The settings are the org
 * policy's `aiTurnBudget`: a lower one holds earlier, one above four times is clamped, none keeps the
 * defaults (control), and the schema refuses a negative, fractional or unknown limit.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import { type PolicyDocument, PolicyDocumentSchema } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { argvHashOf } from '../approvals.js';
import {
  AI_TURN_BUDGET,
  orgTurnBudgetSettings,
  TURN_BUDGET_DEFAULTS,
  TURN_BUDGET_MAX_FACTOR,
  turnBudget,
  turnBudgetOf,
} from '../guards/budget.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { GUARD_MODULES } from '../guards/registry.js';
import { type AiToolContext, type AiToolGate, type AiToolRun, runAiTool } from '../tools.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const GRAND_OK: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

const guid = (n: number): string => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;

const family = (n: number, forks: string[]) => ({
  grand: 'latest',
  placement: { machine: 'm1' },
  tags: Object.fromEntries([
    ['latest', { repositoryGuid: guid(n) }],
    ...forks.map((tag, i) => [
      tag,
      { repositoryGuid: guid(n + i + 1), grandGuid: guid(n), parentGuid: guid(n) },
    ]),
  ]),
});

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  resources: {
    machines: {
      m1: { ip: '10.1.1.1', user: 'root', port: 22 },
      m2: { ip: '10.1.1.2', user: 'root', port: 22 },
    },
    repositories: { shop: family(1, ['trial', 'b', 'c', 'd']) },
  },
  encryption: { mode: 'plaintext' },
  policy: GRAND_OK,
} as RdcConfig;

function turn(turnId: string): AiConversationFacts {
  return {
    userTexts: ['work on shop:trial shop:b shop:c shop:d on m1 and m2'],
    answers: [],
    turnId,
    requestIdOf: (toolCallId) => `conv-1:${toolCallId}`,
    now: () => 1_700_000_000_000,
  };
}

function recorder() {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: '{"success":true}',
      stderr: '',
    });
  };
  return { runs, run };
}

function contextOf(
  run: AiToolContext['run'],
  facts: AiConversationFacts,
  config: RdcConfig = CONFIG
): AiToolContext {
  const gate: AiToolGate = { ...TEST_GATE, facts };
  return { principal: OWNER, config, run, gate, redactor: createRedactor() };
}

/** The config with an org policy that carries `aiTurnBudget`. */
function withBudget(aiTurnBudget: Record<string, unknown>): RdcConfig {
  return { ...CONFIG, policy: { ...GRAND_OK, aiTurnBudget } as PolicyDocument };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

let calls = 0;
const nextCall = () => ({ toolCallId: `call-${++calls}` });

beforeEach(() => {
  clearTurnLedgers();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the turn budget', () => {
  it('is the turn-budget slot of the registry', () => {
    expect(GUARD_MODULES['turn-budget']).toBe(turnBudget);
  });

  it('eight restarts in one turn run five and then ask', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    const variants: Record<string, unknown>[] = [
      {},
      { tls: true },
      { skip_checkpoint: true },
      { no_start: true },
    ];
    const answers = [];
    for (const ref of ['shop:trial', 'shop:b']) {
      for (const variant of variants) {
        answers.push(await runAiTool(ctx, spec('repo_up'), { ref, ...variant }, nextCall()));
      }
    }
    expect(runs).toHaveLength(5);
    expect(answers.slice(0, 5).every((a) => a.status === 'ok')).toBe(true);
    for (const held of answers.slice(5)) {
      expect(held).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
      expect((held as { reason: string }).reason).toMatch(/5 state-changing calls/);
    }
  });

  it('an approved call over the budget runs once, and the one after it asks again', async () => {
    const { runs, run } = recorder();
    const grants = new Set<string>();
    const ctx = contextOf(run, turn('1'));
    ctx.gate = { ...ctx.gate, takeGrant: (command) => grants.delete(argvHashOf(command)) };
    for (const ref of ['shop:trial', 'shop:b', 'shop:c']) {
      await runAiTool(ctx, spec('repo_up'), { ref }, nextCall());
    }
    const fourth = () => runAiTool(ctx, spec('repo_up'), { ref: 'shop:d' }, nextCall());
    const held = await fourth();
    if (held.status !== 'approval_required') throw new Error('the fourth repo was not held');
    grants.add(argvHashOf(held.command));
    expect(await fourth()).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(4);
    expect(grants.size).toBe(0);
    const next = await runAiTool(ctx, spec('repo_down'), { ref: 'shop:trial' }, nextCall());
    expect(next).toMatchObject({ status: 'ok' });
    const sixth = await runAiTool(ctx, spec('repo_down'), { ref: 'shop:b' }, nextCall());
    expect(sixth).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
  });

  it('a fourth repo in one turn asks', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    for (const ref of ['shop:trial', 'shop:b', 'shop:c']) {
      expect(await runAiTool(ctx, spec('repo_up'), { ref }, nextCall())).toMatchObject({
        status: 'ok',
      });
    }
    const fourth = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:d' }, nextCall());
    expect(fourth).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
    expect((fourth as { reason: string }).reason).toMatch(/3 repos/);
    expect(runs).toHaveLength(3);
  });

  it('a fourth read-write shell command in one turn asks', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    for (const cmd of ['touch /a', 'touch /b', 'touch /c']) {
      expect(
        await runAiTool(ctx, spec('repo_exec'), { ref: 'shop:trial', cmd }, nextCall())
      ).toMatchObject({ status: 'ok' });
    }
    const fourth = await runAiTool(
      ctx,
      spec('repo_exec'),
      { ref: 'shop:trial', cmd: 'touch /d' },
      nextCall()
    );
    expect(fourth).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
    expect((fourth as { reason: string }).reason).toMatch(/shell/);
    expect(runs).toHaveLength(3);
  });

  it('a second machine changed in one turn asks', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    expect(
      await runAiTool(ctx, spec('machine_restart-services'), { name: 'm1' }, nextCall())
    ).toMatchObject({ status: 'ok' });
    const second = await runAiTool(
      ctx,
      spec('machine_restart-services'),
      { name: 'm2' },
      nextCall()
    );
    expect(second).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
    expect((second as { reason: string }).reason).toMatch(/machine/);
    expect(runs).toHaveLength(1);
  });

  it('the next turn starts a fresh budget, and reads spend nothing', async () => {
    const { runs, run } = recorder();
    const first = contextOf(run, turn('1'));
    for (let i = 0; i < 7; i++)
      await runAiTool(first, spec('repo_list'), { machine: 'm1' }, nextCall());
    for (const cmd of ['touch /a', 'touch /b', 'touch /c']) {
      await runAiTool(first, spec('repo_exec'), { ref: 'shop:trial', cmd }, nextCall());
    }
    expect(runs).toHaveLength(10);
    expect(
      await runAiTool(
        contextOf(run, turn('2')),
        spec('repo_exec'),
        { ref: 'shop:trial', cmd: 'touch /d' },
        nextCall()
      )
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(11);
  });
});

describe('the org settings (control)', () => {
  it('a setting above four times a default is clamped to four times', () => {
    expect(TURN_BUDGET_MAX_FACTOR).toBe(4);
    expect(
      turnBudgetOf({
        stateChangingCalls: 1000,
        machinesChanged: 5,
        reposChanged: 13,
        readWriteShell: Number.POSITIVE_INFINITY,
      })
    ).toEqual({ stateChangingCalls: 20, machinesChanged: 4, reposChanged: 12, readWriteShell: 3 });
  });

  it('a lower setting is kept, and a malformed one keeps the default', () => {
    expect(
      turnBudgetOf({
        stateChangingCalls: 2,
        machinesChanged: 0,
        reposChanged: -1,
        readWriteShell: '9',
      })
    ).toEqual({ stateChangingCalls: 2, machinesChanged: 0, reposChanged: 3, readWriteShell: 3 });
    expect(turnBudgetOf(undefined)).toEqual(TURN_BUDGET_DEFAULTS);
  });
});

describe('the org settings in the policy', () => {
  it('an org policy aiTurnBudget lowers the budget the guard holds at', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'), withBudget({ stateChangingCalls: 2 }));
    const answers = [];
    for (const ref of ['shop:trial', 'shop:b', 'shop:c']) {
      answers.push(await runAiTool(ctx, spec('repo_up'), { ref }, nextCall()));
    }
    expect(runs).toHaveLength(2);
    expect(answers[2]).toMatchObject({ status: 'approval_required', code: AI_TURN_BUDGET });
    expect((answers[2] as { reason: string }).reason).toMatch(/\(2\)/);
  });

  it('a setting in the policy above four times a default is clamped to four times', () => {
    const settings = orgTurnBudgetSettings({
      config: withBudget({ stateChangingCalls: 1000, reposChanged: 2 }),
    } as never);
    expect(settings).toEqual({ stateChangingCalls: 1000, reposChanged: 2 });
    expect(turnBudgetOf(settings)).toEqual({
      stateChangingCalls: 20,
      machinesChanged: 1,
      reposChanged: 2,
      readWriteShell: 3,
    });
  });

  it('a config whose policy sets no aiTurnBudget runs on the defaults (control)', () => {
    expect(orgTurnBudgetSettings({ config: CONFIG } as never)).toBeUndefined();
    expect(
      orgTurnBudgetSettings({ config: { ...CONFIG, policy: undefined } } as never)
    ).toBeUndefined();
  });

  it('the policy schema keeps aiTurnBudget strict: whole numbers from 0, no other key', () => {
    const doc = (aiTurnBudget: unknown) => ({ ...GRAND_OK, aiTurnBudget });
    expect(
      PolicyDocumentSchema.safeParse(doc({ stateChangingCalls: 3, readWriteShell: 0 })).success
    ).toBe(true);
    expect(PolicyDocumentSchema.safeParse(doc({ stateChangingCalls: -1 })).success).toBe(false);
    expect(PolicyDocumentSchema.safeParse(doc({ stateChangingCalls: 1.5 })).success).toBe(false);
    expect(PolicyDocumentSchema.safeParse(doc({ turns: 3 })).success).toBe(false);
  });
});

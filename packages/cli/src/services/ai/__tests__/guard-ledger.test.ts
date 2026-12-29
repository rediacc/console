/**
 * The repeat guard over the turn ledger (GR6 of PLAN-sma-guardrails, Design 8), driven through
 * `runAiTool` with a recording runner, so a call the guard answers is proven to have dispatched
 * nothing.
 *
 * Covered: an identical state-changing call after a recorded outcome is answered with that outcome
 * and not run again; a refused call is not recorded, so its retry runs; a failed read-write call
 * stops further changes on that repo for the turn while another repo still runs; the next user turn
 * starts a fresh ledger; reads are never replayed; a host with no user turns keeps no ledger. The
 * ledger is keyed over the dispatcher's requestId: another conversation's identical call runs, a card
 * answered mid-turn keeps the turn's ledger, and a replay names the earlier run's request; a host
 * that names no requestId keeps none (control).
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { argvHashOf } from '../approvals.js';
import {
  AI_REPEAT_AFTER_FAILURE,
  AI_REPEAT_REPLAYED,
  clearTurnLedgers,
  createdRefOf,
  repeatGuard,
} from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { GUARD_MODULES } from '../guards/registry.js';
import { PART_LEFT_NOTE, PROBLEMS_FOUND_NOTE } from '../result-view.js';
import {
  type AiToolContext,
  type AiToolGate,
  type AiToolResult,
  type AiToolRun,
  runAiTool,
} from '../tools.js';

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

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: guid(1) },
          trial: { repositoryGuid: guid(2), grandGuid: guid(1), parentGuid: guid(1) },
          b: { repositoryGuid: guid(3), grandGuid: guid(1), parentGuid: guid(1) },
        },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: GRAND_OK,
} as RdcConfig;

/** A turn whose user named every ref the tests call, so only the guard under test answers. */
function turn(
  turnId: string,
  conversation = 'conv-1',
  answers: string[] = []
): AiConversationFacts {
  return {
    userTexts: ['work on shop:trial and shop:b'],
    answers,
    turnId,
    requestIdOf: (toolCallId) => `${conversation}:${toolCallId}`,
    now: () => 1_700_000_000_000,
  };
}

function recorder(
  outcome: (request: AiToolRun) => Partial<DispatchOutcome['result']> = () => ({}),
  stdout = ''
) {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1, ...outcome(request) },
      stdout,
      stderr: '',
    });
  };
  return { runs, run };
}

function contextOf(run: AiToolContext['run'], facts?: AiConversationFacts): AiToolContext {
  const gate: AiToolGate = facts ? { ...TEST_GATE, facts } : TEST_GATE;
  return { principal: OWNER, config: CONFIG, run, gate, redactor: createRedactor() };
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

describe('the repeat guard', () => {
  it('is the repeat slot of the registry', () => {
    expect(GUARD_MODULES.repeat).toBe(repeatGuard);
  });

  it('repo up shop:trial three times after an empty result runs once and replays the outcome twice', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    const first = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(first).toMatchObject({ status: 'ok', exitCode: 0 });
    for (let i = 0; i < 2; i++) {
      const again = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
      expect(again).toMatchObject({ status: 'refused', code: AI_REPEAT_REPLAYED });
      expect((again as { reason: string }).reason).toMatch(/ended ok with exit code 0/);
      expect((again as { reason: string }).reason).toMatch(/UNTRUSTED TOOL OUTPUT/);
    }
    expect(runs).toHaveLength(1);
  });

  it('a replayed failure says what is left to do instead of repeating it', async () => {
    const { runs, run } = recorder(() => ({ success: false, exitCode: 2 }));
    const ctx = contextOf(run, turn('1'));
    const up = () => runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(await up()).toMatchObject({ status: 'failed', exitCode: 2 });
    const again = await up();
    expect(again).toMatchObject({ status: 'refused', code: AI_REPEAT_REPLAYED });
    expect((again as { reason: string }).reason).toMatch(/Do not repeat it: .*tell the user/);
    expect((again as { reason: string }).reason).toMatch(/ended failed with exit code 2/);
    expect(runs).toHaveLength(1);
  });

  it('a refused call is not recorded, so its retry after the recovery point runs', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    const refusal = vi.spyOn(GUARD_MODULES['recovery-point'], 'check').mockReturnValue({
      verdict: 'refused',
      code: 'RECOVERY_POINT_REQUIRED',
      reason: 'planted',
    });
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall())).toMatchObject({
      status: 'refused',
      code: 'RECOVERY_POINT_REQUIRED',
    });
    refusal.mockRestore();
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall())).toMatchObject({
      status: 'ok',
    });
    expect(runs).toHaveLength(1);
  });

  it('a failed read-write exec stops further changes on that repo for the turn; another repo still runs', async () => {
    const { runs, run } = recorder((request) =>
      request.prepared.entry.pathKey === 'repo exec' ? { success: false, exitCode: 1 } : {}
    );
    const ctx = contextOf(run, turn('1'));
    expect(
      await runAiTool(ctx, spec('repo_exec'), { ref: 'shop:trial', cmd: 'touch /x' }, nextCall())
    ).toMatchObject({ status: 'failed', exitCode: 1 });
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall())).toMatchObject({
      status: 'approval_required',
      code: AI_REPEAT_AFTER_FAILURE,
    });
    expect(runs).toHaveLength(1);
    // Control: the failure binds its own repo only.
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:b' }, nextCall())).toMatchObject({
      status: 'ok',
    });
    expect(runs).toHaveLength(2);
  });

  it.each([
    ['PROBLEMS_FOUND', 'warnings'],
    ['NOT_CHECKED', 'failed'],
  ])('a check that ends as %s is %s, and what it found reaches the model', async (code, status) => {
    const printed = JSON.stringify({
      success: false,
      command: 'machine health',
      data: { findings: [{ severity: 'critical', message: 'the disk is full' }] },
      errors: [{ code, message: 'see findings', retryable: false, exitCode: 2 }],
      warnings: [],
    });
    const { run } = recorder(() => ({ success: false, exitCode: 2 }), printed);
    const ctx = contextOf(run, turn('1'));
    const args = { ref: 'shop:trial', cmd: 'true' };
    const read = await runAiTool(ctx, spec('repo_exec'), args, nextCall());
    expect(read).toMatchObject({ status, exitCode: 2 });
    const { output } = read as { output: string };
    expect(output).toContain('the disk is full');
    expect(output.includes(PROBLEMS_FOUND_NOTE)).toBe(status === 'warnings');
  });

  it.each([
    ['PART_LEFT', 'warnings', 'ok'],
    ['EXIT_17', 'failed', 'approval_required'],
  ])('exit 17 as %s is %s, and the next change on the app is %s', async (code, status, then) => {
    const printed = JSON.stringify({
      success: false,
      command: 'repo undelete',
      data: { repository: 'shop:trial' },
      errors: [{ code, message: '"shop:trial" is back on "m1".', retryable: false, exitCode: 17 }],
      warnings: [],
    });
    const { run } = recorder(
      ({ prepared }) =>
        prepared.entry.pathKey === 'repo exec' ? { success: false, exitCode: 17 } : {},
      printed
    );
    const ctx = contextOf(run, turn('1'));
    const first = await runAiTool(
      ctx,
      spec('repo_exec'),
      { ref: 'shop:trial', cmd: 'touch /x' },
      nextCall()
    );
    expect(first).toMatchObject({ status, exitCode: 17 });
    // The sentence and what is left reach the model either way.
    expect((first as { output: string }).output).toContain('is back on');
    expect((first as { output: string }).output.includes(PART_LEFT_NOTE)).toBe(status !== 'failed');
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall())).toMatchObject({
      status: then,
    });
  });

  it('an approved retry after a failure runs once; the next change on the repo asks again', async () => {
    const { runs, run } = recorder((request) =>
      request.prepared.entry.pathKey === 'repo exec' ? { success: false, exitCode: 1 } : {}
    );
    const grants = new Set<string>();
    const ctx = contextOf(run, turn('1'));
    // The chat's gate: every change waits for its card, and an approval leaves one grant for its exact argv.
    ctx.gate = {
      ...ctx.gate,
      hold: () => Promise.resolve({ code: 'AI_HOLD_ASK', reason: 'waits' }),
      takeGrant: (command) => grants.delete(argvHashOf(command)),
    };
    const approve = (held: AiToolResult) => {
      if (held.status !== 'approval_required') throw new Error('the change was not held');
      grants.add(argvHashOf(held.command));
    };
    const exec = { ref: 'shop:trial', cmd: 'touch /x' };
    approve(await runAiTool(ctx, spec('repo_exec'), exec, nextCall()));
    expect(await runAiTool(ctx, spec('repo_exec'), exec, nextCall())).toMatchObject({
      status: 'failed',
    });
    const up = () => runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    const held = await up();
    expect(held).toMatchObject({ status: 'approval_required', code: AI_REPEAT_AFTER_FAILURE });
    approve(held);
    expect(await up()).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(2);
    expect(grants.size).toBe(0);
    const down = await runAiTool(ctx, spec('repo_down'), { ref: 'shop:trial' }, nextCall());
    expect(down).toMatchObject({ status: 'approval_required', code: AI_REPEAT_AFTER_FAILURE });
    expect(runs).toHaveLength(2);
  });

  it('the next user turn starts a fresh ledger', async () => {
    const { runs, run } = recorder();
    await runAiTool(contextOf(run, turn('1')), spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(
      await runAiTool(contextOf(run, turn('2')), spec('repo_up'), { ref: 'shop:trial' }, nextCall())
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(2);
  });

  it('a read is never replayed', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    for (let i = 0; i < 2; i++) {
      expect(await runAiTool(ctx, spec('repo_list'), { machine: 'm1' }, nextCall())).toMatchObject({
        status: 'ok',
      });
    }
    expect(runs).toHaveLength(2);
  });

  it('a host with no user turns keeps no ledger: its calls run each time', async () => {
    const { runs, run } = recorder();
    for (let i = 0; i < 3; i++) {
      await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    }
    expect(runs).toHaveLength(3);
  });

  it("is keyed over the dispatcher's requestId: another conversation's identical call runs", async () => {
    const { runs, run } = recorder();
    await runAiTool(
      contextOf(run, turn('1', 'conv-a')),
      spec('repo_up'),
      { ref: 'shop:trial' },
      nextCall()
    );
    expect(
      await runAiTool(
        contextOf(run, turn('1', 'conv-b')),
        spec('repo_up'),
        { ref: 'shop:trial' },
        nextCall()
      )
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(2);
  });

  it('a card answered mid-turn keeps the turn ledger, and the replay carries no request id', async () => {
    const { runs, run } = recorder();
    const opened = await runAiTool(
      contextOf(run, turn('1')),
      spec('repo_up'),
      { ref: 'shop:trial' },
      { toolCallId: 'up-first' }
    );
    expect(opened).toMatchObject({ status: 'ok' });
    const answered = await runAiTool(
      contextOf(run, turn('1', 'conv-1', ['shop:trial'])),
      spec('repo_up'),
      { ref: 'shop:trial' },
      nextCall()
    );
    expect(answered).toMatchObject({ status: 'refused', code: AI_REPEAT_REPLAYED });
    expect((answered as { reason: string }).reason).toMatch(/Go on from that result/);
    // The id is random in a real chat, so it would make two equal conversations differ.
    expect((answered as { reason: string }).reason).not.toMatch(/up-first|conv-1/);
    expect(runs).toHaveLength(1);
  });

  it('a host that names no dispatcher requestId keeps no ledger (control)', async () => {
    const { runs, run } = recorder();
    const facts = { ...turn('1'), requestIdOf: null };
    for (let i = 0; i < 2; i++) {
      await runAiTool(contextOf(run, facts), spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    }
    expect(runs).toHaveLength(2);
  });

  it('records the fork a repo fork creates and the repo a create names', () => {
    const fork = listProxyTools().find((e) => e.name === 'repo_fork');
    expect(fork).toBeDefined();
    expect(
      createdRefOf({
        entry: { pathKey: 'repo fork', createsGrand: null } as never,
        command: { pathKey: 'repo fork', params: { tag: 'try' }, positionals: { ref: 'shop' } },
      })
    ).toBe('shop:try');
    expect(
      createdRefOf({
        entry: { pathKey: 'repo create', createsGrand: { namePositional: 'name' } } as never,
        command: { pathKey: 'repo create', params: {}, positionals: { name: 'blog' } },
      })
    ).toBe('blog');
  });
});

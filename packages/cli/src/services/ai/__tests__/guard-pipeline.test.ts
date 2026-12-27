/**
 * The required gate and the guard pipeline (GR1 of PLAN-sma-security-first, Design 1 and 2 of
 * PLAN-sma-guardrails).
 *
 * Covered, every bypass the box names refused: a host context built without a gate fails to
 * compile (a negative-compile fixture outside both tsconfig includes, with a control that compiles),
 * a context that reaches `runAiTool` without one at run time is refused, the named constants hold
 * nothing and grant nothing, a caution call on a fork in Ask mode is held through the pipeline, a
 * slot's refusal or hold stops the call before dispatch, a grant never clears a slot's stop, a slot
 * that throws refuses the call, and the result envelope slot shapes the run's result. The runner is
 * a recorder, so a refused or held call is proven to have dispatched nothing.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nearestNodeModules, nodeBin } from '../../../__tests__/node-bin.js';
import { createRedactor } from '../../redact/redactor.js';
import { chatGateOf } from '../../serve/ai-chat-tools.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { autonomyHold } from '../autonomy.js';
import {
  type AiConversationFacts,
  GATE_MISSING,
  GUARD_FAILED,
  type GuardCall,
  MCP_GATE,
  NO_CONVERSATION_FACTS,
  runGuardChecks,
  TEST_GATE,
} from '../guards/pipeline.js';
import {
  CORE_GUARD_SLOTS,
  GUARD_MODULES,
  GUARD_SLOTS,
  type PluggableGuardSlot,
} from '../guards/registry.js';
import { type AiToolContext, type AiToolGate, type AiToolRun, runAiTool } from '../tools.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const CLI_ROOT = resolve(HERE, '../../../..');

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
          latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' },
          trial: {
            repositoryGuid: '22222222-2222-4222-8222-222222222222',
            grandGuid: '11111111-1111-4111-8111-111111111111',
            parentGuid: '11111111-1111-4111-8111-111111111111',
          },
        },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: GRAND_OK,
} as RdcConfig;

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

function contextOf(run: AiToolContext['run'], gate: AiToolGate = TEST_GATE): AiToolContext {
  return { principal: OWNER, config: CONFIG, run, gate, redactor: createRedactor() };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const CALL = { toolCallId: 'call-1' };

const byName = (a: string, b: string): number => a.localeCompare(b);

/** The chat's Ask mode, as ai-routes.ts builds it, with no allowance and no grant. */
const ASK_GATE: AiToolGate = {
  hold: (call) =>
    autonomyHold({ mode: 'ask', risk: call.risk, pathKey: call.command.pathKey, allowed: false }),
  takeGrant: () => false,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the gate is required by type', () => {
  it('a host context without a gate fails to compile, naming the gate; the same context with TEST_GATE compiles', () => {
    const dir = mkdtempSync(join(tmpdir(), 'guard-gate-'));
    const tools = join(CLI_ROOT, 'src/services/ai/tools.js');
    const pipeline = join(CLI_ROOT, 'src/services/ai/guards/pipeline.js');
    const fixture = readFileSync(join(HERE, 'fixtures/guard-missing-gate.fixture.txt'), 'utf8');
    const missing = join(dir, 'missing-gate.ts');
    const control = join(dir, 'with-gate.ts');
    writeFileSync(
      missing,
      fixture
        .replaceAll('__TOOLS__', tools)
        .replaceAll('__PIPELINE__', pipeline)
        .replace('/*__GATE__*/', '')
    );
    writeFileSync(
      control,
      fixture
        .replaceAll('__TOOLS__', tools)
        .replaceAll('__PIPELINE__', pipeline)
        .replace('/*__GATE__*/', 'gate: TEST_GATE,')
    );
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(CLI_ROOT, 'tsconfig.json'),
        compilerOptions: {
          noEmit: true,
          composite: false,
          incremental: false,
          declaration: false,
          declarationMap: false,
          // The fixture copies live in a temporary directory; noEmit, so rootDir only bounds reach.
          rootDir: '/',
          typeRoots: [nearestNodeModules('@types')],
          types: ['node'],
        },
        // The CLI's ambient declarations, which its own include reaches through src/types.
        files: [
          missing,
          control,
          ...readdirSync(join(CLI_ROOT, 'src/types'))
            .filter((name) => name.endsWith('.d.ts'))
            .map((name) => join(CLI_ROOT, 'src/types', name)),
        ],
        include: [],
        references: [],
      })
    );
    const tsc = spawnSync(nodeBin('tsc'), ['--noEmit', '-p', join(dir, 'tsconfig.json')], {
      encoding: 'utf8',
    });
    const out = `${tsc.stdout}${tsc.stderr}`;
    expect(tsc.status, out).not.toBe(0);
    const errors = out.split('\n').filter((line) => line.includes('error TS'));
    expect(errors.length, out).toBeGreaterThan(0);
    // Every error is the missing gate in the fixture without one; the control compiles clean.
    for (const line of errors) {
      expect(line, out).toContain('missing-gate.ts');
      expect(line, out).toMatch(/Property 'gate' is missing/);
    }
  }, 240_000);
});

describe('the gate at run time', () => {
  it('a context that reaches runAiTool without a gate is refused and runs nothing', async () => {
    const { runs, run } = recorder();
    const ctx = { principal: OWNER, config: CONFIG, run } as unknown as AiToolContext;
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, CALL)).toMatchObject({
      status: 'refused',
      code: GATE_MISSING,
    });
    expect(runs).toHaveLength(0);
  });

  it('a gate missing its hold or its grant is refused too', async () => {
    const { runs, run } = recorder();
    const noHold = { takeGrant: () => true } as unknown as AiToolGate;
    const noGrant = { hold: () => Promise.resolve(null) } as unknown as AiToolGate;
    for (const gate of [noHold, noGrant]) {
      expect(
        await runAiTool(contextOf(run, gate), spec('repo_up'), { ref: 'shop:trial' }, CALL)
      ).toMatchObject({ status: 'refused', code: GATE_MISSING });
    }
    expect(runs).toHaveLength(0);
  });

  it('MCP_GATE and TEST_GATE carry their reason, hold nothing and grant nothing', async () => {
    for (const gate of [MCP_GATE, TEST_GATE]) {
      expect(gate.reason.length).toBeGreaterThan(40);
      expect(Object.isFrozen(gate)).toBe(true);
      expect(gate.takeGrant({ pathKey: 'repo delete', params: {}, positionals: {} })).toBe(false);
    }
    expect(MCP_GATE.reason).not.toBe(TEST_GATE.reason);
    // A confirmation decide() asks for is never granted under either: the call asks and runs nothing.
    const { runs, run } = recorder();
    for (const gate of [MCP_GATE, TEST_GATE]) {
      const ctx = {
        ...contextOf(run, gate),
        agentGrant: { allowGrandRepos: ['shop'], allowClusterOps: false },
      };
      expect(await runAiTool(ctx, spec('repo_delete'), { ref: 'shop' }, CALL)).toMatchObject({
        status: 'approval_required',
      });
    }
    expect(runs).toHaveLength(0);
  });
});

describe('the pipeline in runAiTool', () => {
  it('a caution call on a fork in Ask mode is held through the pipeline, and runs in Skip (control)', async () => {
    const { runs, run } = recorder();
    const seen: string[] = [];
    for (const slot of Object.keys(GUARD_MODULES) as PluggableGuardSlot[]) {
      const module = GUARD_MODULES[slot];
      if (module.check) {
        vi.spyOn(module, 'check').mockImplementation(() => {
          seen.push(slot);
          return null;
        });
      }
    }
    const held = await runAiTool(
      contextOf(run, ASK_GATE),
      spec('repo_up'),
      { ref: 'shop:trial' },
      CALL
    );
    expect(held).toMatchObject({
      status: 'approval_required',
      code: 'AI_HOLD_ASK',
      risk: 'caution',
    });
    expect(runs).toHaveLength(0);
    // Every slot ahead of the mode hold ran, in Design 1's order; the state digest after it did not.
    const beforeMode = GUARD_SLOTS.slice(0, GUARD_SLOTS.indexOf('mode-hold')).filter(
      (slot) => !(CORE_GUARD_SLOTS as readonly string[]).includes(slot)
    );
    expect(seen).toEqual(beforeMode);

    seen.length = 0;
    const skip: AiToolGate = {
      hold: (call) =>
        autonomyHold({
          mode: 'skip',
          risk: call.risk,
          pathKey: call.command.pathKey,
          allowed: false,
        }),
      takeGrant: () => false,
    };
    expect(
      await runAiTool(contextOf(run, skip), spec('repo_up'), { ref: 'shop:trial' }, CALL)
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
    expect(seen).toContain('state-digest');
  });

  it('a slot refusal stops the call before dispatch, even under a gate that holds nothing', async () => {
    const { runs, run } = recorder();
    vi.spyOn(GUARD_MODULES.target, 'check').mockReturnValue({
      verdict: 'refused',
      code: 'TARGET_UNRESOLVED',
      reason: 'planted',
    });
    expect(await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:trial' }, CALL)).toEqual({
      status: 'refused',
      code: 'TARGET_UNRESOLVED',
      reason: 'planted',
    });
    expect(runs).toHaveLength(0);
  });

  it('a slot hold asks for approval and a grant never clears it', async () => {
    const { runs, run } = recorder();
    const taken: unknown[] = [];
    const grantsAll: AiToolGate = {
      hold: () => Promise.resolve(null),
      takeGrant: (command) => {
        taken.push(command);
        return true;
      },
    };
    vi.spyOn(GUARD_MODULES['class-hold'], 'check').mockResolvedValue({
      verdict: 'held',
      code: 'AI_HOLD_CLASS_X',
      reason: 'planted',
    });
    expect(
      await runAiTool(contextOf(run, grantsAll), spec('repo_up'), { ref: 'shop:trial' }, CALL)
    ).toMatchObject({ status: 'approval_required', code: 'AI_HOLD_CLASS_X', risk: 'caution' });
    expect(taken).toHaveLength(0);
    expect(runs).toHaveLength(0);
  });

  it('a grant that confirms a policy answer does not skip the slots after decide()', async () => {
    const { runs, run } = recorder();
    const grantsAll: AiToolGate = { hold: () => Promise.resolve(null), takeGrant: () => true };
    vi.spyOn(GUARD_MODULES['turn-budget'], 'check').mockReturnValue({
      verdict: 'refused',
      code: 'AI_TURN_BUDGET',
      reason: 'planted',
    });
    const ctx = {
      ...contextOf(run, grantsAll),
      agentGrant: { allowGrandRepos: ['shop'], allowClusterOps: false },
    };
    expect(await runAiTool(ctx, spec('repo_delete'), { ref: 'shop' }, CALL)).toMatchObject({
      status: 'refused',
      code: 'AI_TURN_BUDGET',
    });
    expect(runs).toHaveLength(0);
  });

  it('a slot that throws refuses the call and runs nothing', async () => {
    const { runs, run } = recorder();
    vi.spyOn(GUARD_MODULES.repeat, 'check').mockImplementation(() => {
      throw new Error('planted');
    });
    expect(
      await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:trial' }, CALL)
    ).toMatchObject({
      status: 'refused',
      code: GUARD_FAILED,
    });
    expect(runs).toHaveLength(0);
  });

  it('the result envelope slot shapes the run result', async () => {
    const { run } = recorder();
    vi.spyOn(GUARD_MODULES['result-envelope'], 'shape').mockImplementation(
      (_call, result) =>
        ({
          ...result,
          reason: 'shaped',
        }) as typeof result
    );
    expect(
      await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:trial' }, CALL)
    ).toMatchObject({
      status: 'ok',
      reason: 'shaped',
    });
  });

  it('a slot reads the conversation facts the gate carries, and none without them', async () => {
    const { run } = recorder();
    const facts: AiConversationFacts = {
      userTexts: ['start shop:trial'],
      answers: ['shop:trial'],
      turnId: 'turn-7',
      requestIdOf: (id) => `conv-7:${id}`,
      now: () => 1_700_000_000_000,
    };
    const calls: GuardCall[] = [];
    vi.spyOn(GUARD_MODULES['named-targets'], 'check').mockImplementation((call) => {
      calls.push(call);
      return null;
    });
    await runAiTool(
      contextOf(run, { ...TEST_GATE, facts }),
      spec('repo_up'),
      { ref: 'shop:trial' },
      CALL
    );
    await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:trial' }, CALL);
    expect(calls[0]?.facts).toBe(facts);
    expect(calls[0]).toMatchObject({
      toolCallId: 'call-1',
      risk: 'caution',
      command: { pathKey: 'repo up' },
    });
    expect(calls[1]?.facts).toBe(NO_CONVERSATION_FACTS);
    expect(NO_CONVERSATION_FACTS.userTexts).toEqual([]);
    expect(NO_CONVERSATION_FACTS.answers).toEqual([]);
  });
});

describe('the chat host', () => {
  it('passes the chat gate with the turn facts, and a call under it reads them', async () => {
    const { run } = recorder();
    const facts: AiConversationFacts = {
      userTexts: ['start shop:trial'],
      answers: [],
      turnId: 'turn-1',
      requestIdOf: (id) => `conv-1:${id}`,
      now: () => 0,
    };
    const taken: unknown[] = [];
    const chat: AiToolGate = {
      hold: () => Promise.resolve({ code: 'AI_HOLD_ASK', reason: 'Ask mode.' }),
      takeGrant: (command) => {
        taken.push(command);
        return false;
      },
    };
    const gate = chatGateOf({ gate: chat, facts });
    expect(gate.facts).toBe(facts);
    const calls: GuardCall[] = [];
    vi.spyOn(GUARD_MODULES['named-targets'], 'check').mockImplementation((call) => {
      calls.push(call);
      return null;
    });
    // The chat gate's own hold and grant still answer: the call is held, and its grant was asked for.
    expect(
      await runAiTool(contextOf(run, gate), spec('repo_up'), { ref: 'shop:trial' }, CALL)
    ).toMatchObject({ status: 'approval_required', code: 'AI_HOLD_ASK' });
    expect(taken).toHaveLength(1);
    expect(calls[0]?.facts).toBe(facts);
    // No facts on the host: the gate is the chat gate itself.
    expect(chatGateOf({ gate: chat })).toBe(chat);
  });
});

describe('the registry', () => {
  it('lists the slots of Design 1 in order, and every slot that is not a core step has its module', () => {
    expect(GUARD_SLOTS).toEqual([
      'target',
      'settings-file',
      'named-targets',
      'repeat',
      'decide',
      'mcp-irreversible',
      'class-hold',
      'recovery-point',
      'offsite-copy',
      'shell',
      'placeholder',
      'turn-budget',
      'mode-hold',
      'state-digest',
      'result-envelope',
    ]);
    expect(CORE_GUARD_SLOTS).toEqual(['decide', 'mode-hold']);
    const pluggable = GUARD_SLOTS.filter(
      (s) => !(CORE_GUARD_SLOTS as readonly string[]).includes(s)
    );
    expect(Object.keys(GUARD_MODULES).sort(byName)).toEqual([...pluggable].sort(byName));
    for (const slot of pluggable) {
      expect(GUARD_MODULES[slot as PluggableGuardSlot].slot).toBe(slot);
    }
  });

  it('the pipeline runs core steps in their place and stops at the first stop', async () => {
    const order: string[] = [];
    const call = { facts: NO_CONVERSATION_FACTS } as GuardCall;
    const modules = Object.fromEntries(
      (Object.keys(GUARD_MODULES) as PluggableGuardSlot[]).map((slot) => [
        slot,
        {
          slot,
          check: () => {
            order.push(slot);
            return slot === 'shell'
              ? { verdict: 'refused' as const, code: 'X', reason: 'stop' }
              : null;
          },
        },
      ])
    ) as unknown as typeof GUARD_MODULES;
    const stop = await runGuardChecks(
      call,
      {
        decide: () => {
          order.push('decide');
          return Promise.resolve(null);
        },
        'mode-hold': () => {
          order.push('mode-hold');
          return Promise.resolve(null);
        },
      },
      modules
    );
    expect(stop).toEqual({ verdict: 'refused', code: 'X', reason: 'stop' });
    expect(order).toEqual(GUARD_SLOTS.slice(0, GUARD_SLOTS.indexOf('shell') + 1));
  });

  it("a hold is handed to every slot's held before it is answered, a throwing one passed over; a refusal is not (control)", async () => {
    const call = { facts: NO_CONVERSATION_FACTS } as GuardCall;
    const run = async (verdict: 'held' | 'refused') => {
      const seen: string[] = [];
      const modules = Object.fromEntries(
        (Object.keys(GUARD_MODULES) as PluggableGuardSlot[]).map((slot) => [
          slot,
          {
            slot,
            held: () => {
              seen.push(slot);
              if (slot === 'repeat') throw new Error('planted');
            },
          },
        ])
      ) as unknown as typeof GUARD_MODULES;
      const stop = await runGuardChecks(
        call,
        {
          decide: () => Promise.resolve(null),
          'mode-hold': () => Promise.resolve({ verdict, code: 'H', reason: 'stop' }),
        },
        modules
      );
      return { stop, seen };
    };
    const held = await run('held');
    expect(held.stop).toEqual({ verdict: 'held', code: 'H', reason: 'stop' });
    expect(held.seen).toEqual(
      GUARD_SLOTS.filter((slot) => !CORE_GUARD_SLOTS.includes(slot as never))
    );
    const refused = await run('refused');
    expect(refused.stop).toMatchObject({ verdict: 'refused' });
    expect(refused.seen).toEqual([]);
  });
});

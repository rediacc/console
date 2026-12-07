/**
 * State-bound approvals (GR25 of PLAN-sma-guardrails, Design 12), driven through `runAiTool` with a
 * recording runner and a chat-like gate: Ask mode holds every caution call, an approval leaves one
 * grant for the exact argv (approvals.ts `argvHashOf`), and the resume runs the call again.
 *
 * Covered: an approval answered after the fixture repo moved machine, or was deleted and created
 * again under the same name, is refused with the new facts and a fresh card, and nothing runs; the
 * fresh card's approval then runs it once; a model that asks again under a new tool call id still
 * meets the state the approval saw; a run state the reader reports is part of the digest. Control: an
 * approval answered with the world unchanged runs at once, and Skip mode runs with no card.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { argvHashOf } from '../approvals.js';
import { autonomyHold } from '../autonomy.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import type { AiConversationFacts } from '../guards/pipeline.js';
import { GUARD_MODULES } from '../guards/registry.js';
import {
  AI_STATE_MOVED,
  clearStateSightings,
  type RunState,
  stateDigest,
  stateDigestGuard,
} from '../guards/state.js';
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

function configOf(machine: string, trialGuid = guid(2)): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cc',
    version: 1,
    resources: {
      machines: {
        m1: { ip: '10.1.1.1', user: 'root', port: 22 },
        m2: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine },
          tags: {
            latest: { repositoryGuid: guid(1) },
            trial: { repositoryGuid: trialGuid, grandGuid: guid(1) },
          },
        },
      },
    },
    encryption: { mode: 'plaintext' },
    policy: GRAND_OK,
  } as RdcConfig;
}

const FACTS: AiConversationFacts = {
  userTexts: ['restart shop:trial'],
  answers: [],
  turnId: '1',
  requestIdOf: (toolCallId) => `conv-1:${toolCallId}`,
  now: () => Date.now(),
};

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

/** A chat in `mode` whose approvals leave one grant per exact argv, as approvals.ts does. */
function chat(mode: 'ask' | 'skip') {
  const grants = new Set<string>();
  const gate: AiToolGate = {
    hold: (call) =>
      autonomyHold({ mode, risk: call.risk, pathKey: call.command.pathKey, allowed: false }),
    takeGrant: (command) => grants.delete(argvHashOf(command)),
    facts: FACTS,
  };
  const approve = (answer: unknown): void => {
    const held = answer as { status: string; command: Parameters<typeof argvHashOf>[0] };
    expect(held.status).toBe('approval_required');
    grants.add(argvHashOf(held.command));
  };
  return { gate, approve };
}

function contextOf(run: AiToolContext['run'], gate: AiToolGate, config: RdcConfig): AiToolContext {
  return { principal: OWNER, config, run, gate };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const UP = { ref: 'shop:trial' };
let ids = 0;
const freshId = () => `call-${++ids}`;
const reasonOf = (answer: unknown): string => (answer as { reason: string }).reason;

beforeEach(() => {
  clearTurnLedgers();
  clearStateSightings();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('state-bound approvals', () => {
  it('is the state-digest slot of the registry', () => {
    expect(GUARD_MODULES['state-digest']).toBe(stateDigest);
  });

  it('an approval answered after the repo moved machine is refused with the new facts, and nothing runs', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    const call = { toolCallId: freshId() };
    const held = await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call);
    expect(held).toMatchObject({ status: 'approval_required', code: 'AI_HOLD_ASK' });
    approve(held);
    // The world moves before the resume: shop's family is now placed on m2.
    const moved = await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, call);
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toMatch(/When the approval was asked, shop:trial is a fork on m1/);
    expect(reasonOf(moved)).toMatch(/Now shop:trial is a fork on m2/);
    expect(runs).toHaveLength(0);
    // The fresh card's approval runs it once.
    approve(moved);
    expect(
      await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, call)
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('a repo deleted and created again under the same name is another target', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    const call = { toolCallId: freshId() };
    approve(await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call));
    const moved = await runAiTool(
      contextOf(run, gate, configOf('m1', guid(7))),
      spec('repo_up'),
      UP,
      call
    );
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toContain(guid(7));
    expect(runs).toHaveLength(0);
  });

  it('a model that asks again under a new tool call id still meets the state the approval saw', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, {
        toolCallId: freshId(),
      })
    );
    expect(
      await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, {
        toolCallId: freshId(),
      })
    ).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(runs).toHaveLength(0);
  });

  it('control: an approval answered with the world unchanged runs at once', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    const call = { toolCallId: freshId() };
    approve(await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call));
    expect(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call)
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('control: Skip mode runs with no card', async () => {
    const { runs, run } = recorder();
    const { gate } = chat('skip');
    expect(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, {
        toolCallId: freshId(),
      })
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('a run state the reader reports is part of the digest', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    let running: RunState = 'running';
    const guard = stateDigestGuard(() => running);
    vi.spyOn(GUARD_MODULES['state-digest'], 'check').mockImplementation(
      (c) => guard.check?.(c) ?? null
    );
    const call = { toolCallId: freshId() };
    approve(await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call));
    running = 'stopped';
    const moved = await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call);
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toMatch(/\), running\..*\), stopped\./s);
    expect(runs).toHaveLength(0);
  });
});

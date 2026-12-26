/**
 * State-bound approvals (GR25 of PLAN-sma-guardrails, Design 12), driven through `runAiTool` with a
 * recording runner and a chat-like gate wired as the chat route wires it: Ask mode holds every caution
 * call, the held call's state goes onto the approval token (approvals.ts `AiApprovalLedger.issue`), an
 * approval leaves one grant for the exact argv carrying that state, and the resume runs the call again.
 *
 * Covered: the token records the state digest of the held call's target and hands it to the call that
 * spends its grant; an approval answered after the fixture repo moved machine, or was deleted and
 * created again under the same name, is refused with the new facts and a fresh card, and nothing runs;
 * the fresh card's approval then runs it once; a model that asks again under a new tool call id still
 * meets the state the approval saw; a run state the reader reports is part of the digest; a state that
 * could not be read at the hold refuses the approved run. Control: an approval answered with the world
 * unchanged runs at once, Skip mode runs with no card, and a token issued with no state (an
 * `ask_form` card) runs on its approval.
 */

import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { AiApprovalLedger, type ApprovalState } from '../approvals.js';
import { autonomyHold } from '../autonomy.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import type { AiConversationFacts } from '../guards/pipeline.js';
import { GUARD_MODULES } from '../guards/registry.js';
import {
  AI_STATE_MOVED,
  type RunState,
  stateDigest,
  stateDigestGuard,
  stateDigestOf,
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
            trial: { repositoryGuid: trialGuid, grandGuid: guid(1), parentGuid: guid(1) },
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

/**
 * A chat in `mode` wired as the chat route wires it (ai-routes.ts): a held call's state is kept by
 * its tool call id and recorded on the token its card gets, and the call that spends the grant reads
 * the state the token recorded.
 */
function chat(mode: 'ask' | 'skip', ledger: AiApprovalLedger = new AiApprovalLedger()) {
  const heldStates = new Map<string, ApprovalState>();
  const gate: AiToolGate = {
    hold: (call) =>
      autonomyHold({ mode, risk: call.risk, pathKey: call.command.pathKey, allowed: false }),
    takeGrant: (command) => ledger.takeGrant(OWNER, 'conv-1', command),
    facts: {
      ...FACTS,
      approvalState: {
        held: (toolCallId, state) => heldStates.set(toolCallId, state),
        approved: (command) => ledger.approvedState(OWNER, 'conv-1', command),
      },
    },
  };
  /** Issue the held call's token as the turn loop does, then answer it with an approval. */
  const approve = async (answer: unknown, toolCallId: string, withState = true): Promise<void> => {
    const held = answer as { status: string; command: AiApprovalCommand };
    expect(held.status).toBe('approval_required');
    const state = withState ? heldStates.get(toolCallId) : undefined;
    const approvalToken = ledger.issue(OWNER, 'conv-1', toolCallId, held.command, state);
    const verdict = await ledger.submit({
      principal: OWNER,
      conversationId: 'conv-1',
      toolCallId,
      approvalToken,
      decision: 'approve',
      command: held.command,
      stepUpMethod: null,
      destructive: false,
      grand: false,
    });
    expect(verdict).toEqual({ ok: true });
  };
  return { gate, approve, heldStates };
}

function contextOf(run: AiToolContext['run'], gate: AiToolGate, config: RdcConfig): AiToolContext {
  return { principal: OWNER, config, run, gate, redactor: createRedactor() };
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
    await approve(held, call.toolCallId);
    // The world moves before the resume: shop's family is now placed on m2.
    const moved = await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, call);
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toMatch(/When the approval was asked, shop:trial is a fork on m1/);
    expect(reasonOf(moved)).toMatch(/Now shop:trial is a fork on m2/);
    expect(runs).toHaveLength(0);
    // The fresh card's approval runs it once.
    await approve(moved, call.toolCallId);
    expect(
      await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, call)
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('a repo deleted and created again under the same name is another target', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    const call = { toolCallId: freshId() };
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call),
      call.toolCallId
    );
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
    const first = freshId();
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, {
        toolCallId: first,
      }),
      first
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
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call),
      call.toolCallId
    );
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
    const registered = GUARD_MODULES['state-digest'];
    vi.spyOn(registered, 'check').mockImplementation((c) => guard.check?.(c) ?? null);
    vi.spyOn(registered, 'held').mockImplementation((c) => guard.held?.(c));
    const call = { toolCallId: freshId() };
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call),
      call.toolCallId
    );
    running = 'stopped';
    const moved = await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call);
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toMatch(/\), running\..*\), stopped\./s);
    expect(runs).toHaveLength(0);
  });

  it('a state that could not be read at the hold refuses the approved run', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    // The first read is the one at the hold; every later one answers.
    let reads = 0;
    const guard = stateDigestGuard(() => {
      reads += 1;
      if (reads === 1) throw new Error('renet unreachable');
      return 'running';
    });
    const registered = GUARD_MODULES['state-digest'];
    vi.spyOn(registered, 'check').mockImplementation((c) => guard.check?.(c) ?? null);
    vi.spyOn(registered, 'held').mockImplementation((c) => guard.held?.(c));
    const call = { toolCallId: freshId() };
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call),
      call.toolCallId
    );
    const moved = await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call);
    expect(moved).toMatchObject({ status: 'approval_required', code: AI_STATE_MOVED });
    expect(reasonOf(moved)).toMatch(/could not be read/);
    expect(runs).toHaveLength(0);
  });

  it('control: a token issued with no state (an ask_form card) runs on its approval', async () => {
    const { runs, run } = recorder();
    const { gate, approve } = chat('ask');
    const call = { toolCallId: freshId() };
    await approve(
      await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call),
      call.toolCallId,
      false
    );
    expect(
      await runAiTool(contextOf(run, gate, configOf('m2')), spec('repo_up'), UP, call)
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });
});

describe('the approval token records the state digest', () => {
  const UP_TRIAL: AiApprovalCommand = {
    pathKey: 'repo up',
    params: {},
    positionals: { ref: 'shop:trial' },
  };

  it("holds the held call's digest on the token, and hands it to the call that spends the grant once", async () => {
    const { run } = recorder();
    const ledger = new AiApprovalLedger();
    const { gate, approve, heldStates } = chat('ask', ledger);
    const call = { toolCallId: freshId() };
    const held = await runAiTool(contextOf(run, gate, configOf('m1')), spec('repo_up'), UP, call);
    const recorded = heldStates.get(call.toolCallId);
    expect(recorded?.digest).toBe(
      stateDigestOf({
        target: 'shop:trial',
        exists: true,
        guid: guid(2),
        kind: 'fork',
        machine: 'm1',
        running: 'unknown',
      })
    );
    await approve(held, call.toolCallId);
    expect(ledger.takeGrant(OWNER, 'conv-1', UP_TRIAL)).toBe(true);
    expect(ledger.approvedState(OWNER, 'conv-1', UP_TRIAL)).toEqual(recorded);
    // Read once: a later call of the same argv spent no grant, so no approval stands behind it.
    expect(ledger.approvedState(OWNER, 'conv-1', UP_TRIAL)).toBeUndefined();
  });

  it('control: a rejected token leaves no grant and no state', async () => {
    const ledger = new AiApprovalLedger();
    const state = { digest: 'd', said: 'shop:trial is a fork on m1' };
    const approvalToken = ledger.issue(OWNER, 'conv-1', 'call-r', UP_TRIAL, state);
    await ledger.submit({
      principal: OWNER,
      conversationId: 'conv-1',
      toolCallId: 'call-r',
      approvalToken,
      decision: 'reject',
      command: UP_TRIAL,
      stepUpMethod: null,
      destructive: false,
      grand: false,
    });
    expect(ledger.takeGrant(OWNER, 'conv-1', UP_TRIAL)).toBe(false);
    expect(ledger.approvedState(OWNER, 'conv-1', UP_TRIAL)).toBeUndefined();
  });
});

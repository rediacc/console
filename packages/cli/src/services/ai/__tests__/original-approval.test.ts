/**
 * A change to an original in the person's own chat (CL13 of PLAN-sma-chat-loop, Design 7). The chat's agent
 * holds no opt-in for originals, so every such call was refused and no approval card could ever show. It is
 * held for the card now, and the approval opens exactly that command on exactly that repository, once.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { argvHashOf } from '../approvals.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { clearWantedRestores } from '../guards/restore-input.js';
import {
  type AiToolContext,
  type AiToolRun,
  ORIGINAL_NEEDS_APPROVAL,
  runAiTool,
} from '../tools.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const OPEN: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};
const CLOSED: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: false },
};
const guid = (n: number): string => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const repo = (n: number) => ({
  grand: 'latest',
  placement: { machine: 'm1' },
  tags: { latest: { repositoryGuid: guid(n) } },
});
const configOf = (policy: PolicyDocument | null): RdcConfig =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cc',
    version: 1,
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: { shop: repo(1), mail: repo(2) },
    },
    encryption: { mode: 'plaintext' },
    ...(policy ? { policy } : {}),
  }) as RdcConfig;

beforeEach(() => {
  clearTurnLedgers();
  clearWantedRestores();
});

/** A chat on the person's own config, with the grants approvals left in it. */
function chat(policy: PolicyDocument | null = OPEN, own = true, more: Partial<AiToolContext> = {}) {
  const runs: AiToolRun[] = [];
  const grants = new Set<string>();
  const taps = new Set<string>();
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: '',
      stderr: '',
    });
  };
  const facts = {
    userTexts: ['shop and mail'],
    answers: [],
    turnId: '1',
    requestIdOf: (id: string) => `conv-1:${id}`,
    now: () => 1_700_000_000_000,
  };
  const ctx: AiToolContext = {
    principal: OWNER,
    config: configOf(policy),
    run,
    redactor: createRedactor(),
    gate: {
      ...TEST_GATE,
      facts,
      takeGrant: (command) => grants.delete(argvHashOf(command)),
      isPasskeyGrant: (command) => taps.has(argvHashOf(command)),
    },
    ...(own ? { askForOriginals: true as const } : {}),
    ...more,
  };
  let calls = 0;
  const call = (tool: string, input: Record<string, unknown>) =>
    runAiTool(ctx, spec(tool), input, { toolCallId: `call-${++calls}` });
  /** What the approval route leaves once the person approved a held call. */
  const approve = (held: Awaited<ReturnType<typeof call>>, withPasskey = false) => {
    if (held.status !== 'approval_required') throw new Error(`not held: ${held.status}`);
    grants.add(argvHashOf(held.command));
    if (withPasskey) taps.add(argvHashOf(held.command));
  };
  return { call, approve, runs };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const BESIDE = { 'artifact-ref': 'shop@m1', machine: 'm1', as: 'shop-restored', up: true };

it('holds a change to an original for its card, and runs it once when approved', async () => {
  const { call, approve, runs } = chat();
  const held = await call('repo_up', { ref: 'shop' });
  expect(held).toMatchObject({
    status: 'approval_required',
    code: ORIGINAL_NEEDS_APPROVAL,
    risk: 'grand',
    card: { subject: 'original', name: 'shop' },
  });
  expect(runs).toHaveLength(0);
  approve(held);
  expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'ok' });
  expect(runs).toHaveLength(1);
});

it('restores a backup beside the live one after the approval: the new name needs no opt-in set before', async () => {
  const { call, approve, runs } = chat();
  const held = await call('backup_restore', BESIDE);
  expect(held).toMatchObject({ status: 'approval_required', card: { name: 'shop-restored' } });
  approve(held);
  expect(await call('backup_restore', BESIDE)).toMatchObject({ status: 'ok' });
  expect(runs).toHaveLength(1);
});

it('asks for the name on the loss of an original, which could not even be asked for before', async () => {
  const held = await chat().call('repo_delete', { ref: 'mail' });
  expect(held).toMatchObject({
    status: 'approval_required',
    card: { level: 'red', typedName: 'mail' },
  });
});

it('opens nothing else: another repository, other details or a second run ask again', async () => {
  const { call, approve, runs } = chat();
  approve(await call('repo_up', { ref: 'shop' }));
  for (const [tool, input] of [
    ['repo_up', { ref: 'mail' }],
    ['repo_up', { ref: 'shop', no_start: true }],
    ['repo_down', { ref: 'shop' }],
  ] as const) {
    expect(await call(tool, input), JSON.stringify(input)).toMatchObject({
      status: 'approval_required',
    });
  }
  expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'ok' });
  clearTurnLedgers();
  expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'approval_required' });
  expect(runs).toHaveLength(1);
});

describe('where the organization has no policy', () => {
  const PRESENT = { isPersonPresent: true } as const;

  it("asks on the card, and runs it once with the person's passkey", async () => {
    const { call, approve, runs } = chat(null, true, PRESENT);
    const held = await call('repo_up', { ref: 'shop' });
    expect(held).toMatchObject({ status: 'approval_required', code: ORIGINAL_NEEDS_APPROVAL });
    expect(runs).toHaveLength(0);
    approve(held, true);
    expect(await call('repo_up', { ref: 'mail' })).toMatchObject({ status: 'approval_required' });
    expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'ok' });
    clearTurnLedgers();
    expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'approval_required' });
    expect(runs).toHaveLength(1);
  });

  it('runs nothing on an approval without the passkey', async () => {
    const { call, approve, runs } = chat(null, true, PRESENT);
    approve(await call('repo_up', { ref: 'shop' }));
    expect(await call('repo_up', { ref: 'shop' })).toMatchObject({
      status: 'refused',
      code: 'GRAND_REPO_DENIED',
    });
    expect(runs).toHaveLength(0);
  });

  it('refuses a member, whatever they approve', async () => {
    const { call } = chat(null, true, {
      ...PRESENT,
      principal: { ...OWNER, orgRole: 'member' },
    });
    expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'refused' });
  });

  it('refuses a task that goes on without its page, also with an approval from before', async () => {
    const { call, approve, runs } = chat(null);
    const command = { pathKey: 'repo up', params: {}, positionals: { ref: 'shop' } };
    approve({ status: 'approval_required', command } as never, true);
    expect(await call('repo_up', { ref: 'shop' })).toMatchObject({ status: 'refused' });
    expect(runs).toHaveLength(0);
  });
});

it('goes never past the policy: what the organization closed is refused with no card', async () => {
  for (const policy of [CLOSED]) {
    const { call, runs } = chat(policy, true, { isPersonPresent: true });
    for (const [tool, input] of [
      ['repo_up', { ref: 'shop' }],
      ['backup_restore', BESIDE],
    ] as const) {
      expect(await call(tool, input)).toMatchObject({ status: 'refused' });
    }
    expect(runs).toHaveLength(0);
  }
});

it('control: an agent on a grant, which no person sits at, is refused as before', async () => {
  const { call } = chat(OPEN, false);
  expect(await call('repo_up', { ref: 'shop' })).toMatchObject({
    status: 'refused',
    code: 'AGENT_OPT_IN_MISSING',
  });
});

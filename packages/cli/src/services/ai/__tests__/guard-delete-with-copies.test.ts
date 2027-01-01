/**
 * No original is deleted by working down through its copies. In four recorded runs of the simulator a small model
 * did that, and each time the original and copies were gone that nobody had asked it to delete. The simulator
 * refused an original with copies; the real command refuses only the bare name as ambiguous and deletes the
 * original by its full name (`shop:latest`), so the stop has to hold for both spellings.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { beforeEach, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { clearAskedDeletes, DELETE_WITH_COPIES } from '../guards/delete-with-copies.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { clearWantedRestores } from '../guards/restore-input.js';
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
    userTexts: ['remove shop:trial, shop:b and shop'],
    answers,
    turnId,
    requestIdOf: (toolCallId) => `${conversation}:${toolCallId}`,
    now: () => 1_700_000_000_000,
  };
}

function recorder() {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: '',
      stderr: '',
    });
  };
  return { runs, run };
}

function contextOf(run: AiToolContext['run'], facts?: AiConversationFacts): AiToolContext {
  // The person approves whatever is asked, as in the run that lost everything.
  const gate: AiToolGate = { ...TEST_GATE, ...(facts ? { facts } : {}), takeGrant: () => true };
  const agentGrant = { allowGrandRepos: ['shop', 'shop-restored'], allowClusterOps: false };
  return { principal: OWNER, config: CONFIG, run, gate, agentGrant, redactor: createRedactor() };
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
  clearWantedRestores();
  clearAskedDeletes();
});

const remove = (ctx: AiToolContext, ref: string) =>
  runAiTool(ctx, spec('repo_delete'), { ref }, nextCall());
const without = (...tags: string[]): RdcConfig => {
  const copy = structuredClone(CONFIG);
  for (const tag of tags) delete copy.resources?.repositories?.shop?.tags[tag];
  return copy;
};

it('stops the delete of an original that has copies, and of the copies after it, before anything runs', async () => {
  const { runs, run } = recorder();
  const ctx = contextOf(run, turn('1'));
  const answer = await remove(ctx, 'shop');
  expect(answer).toMatchObject({ status: 'refused', code: DELETE_WITH_COPIES });
  expect((answer as { reason: string }).reason).toMatch(/shop:trial, shop:b/);
  expect((answer as { reason: string }).reason).toMatch(/write/);
  for (const ref of ['shop:trial', 'shop:b', 'shop@m1', 'shop:latest']) {
    expect(await remove(ctx, ref), ref).toMatchObject({ code: DELETE_WITH_COPIES });
  }
  expect(runs).toHaveLength(0);
});

it('holds after a click on a card, and lets all of it go once the person writes', async () => {
  const { runs, run } = recorder();
  await remove(contextOf(run, turn('1')), 'shop');
  const clicked = contextOf(run, turn('2', 'conv-1', ['Yes, delete']));
  expect(await remove(clicked, 'shop:trial')).toMatchObject({ code: DELETE_WITH_COPIES });
  const wrote = { ...turn('3'), userTexts: [...turn('3').userTexts, 'yes, shop and all copies'] };
  for (const ref of ['shop:trial', 'shop:b', 'shop']) {
    expect(await remove(contextOf(run, wrote), ref), ref).toMatchObject({ status: 'ok' });
  }
  expect(runs).toHaveLength(3);
});

it('control: copies alone, and an original without copies, are not concerned', async () => {
  const { run } = recorder();
  const ctx = contextOf(run, turn('1'));
  expect(await remove(ctx, 'shop:trial')).toMatchObject({ status: 'ok' });
  expect(await remove(ctx, 'shop:b')).toMatchObject({ status: 'ok' });
  const alone = { ...contextOf(run, turn('1', 'conv-2')), config: without('trial', 'b') };
  expect(await remove(alone, 'shop')).toMatchObject({ status: 'ok' });
});

it('control: another conversation and a host without one keep no memory of it', async () => {
  const { run } = recorder();
  await remove(contextOf(run, turn('1')), 'shop');
  expect(await remove(contextOf(run, turn('1', 'conv-2')), 'shop:b')).toMatchObject({
    status: 'ok',
  });
  expect(await remove(contextOf(run), 'shop:trial')).toMatchObject({ status: 'ok' });
});

it('stops the original by its full name too, which the command itself would delete with its copies left behind', async () => {
  const { runs, run } = recorder();
  const named = { ...turn('1'), userTexts: ['delete shop:latest'] };
  expect(await remove(contextOf(run, named), 'shop:latest')).toMatchObject({
    code: DELETE_WITH_COPIES,
  });
  expect(runs).toHaveLength(0);
});

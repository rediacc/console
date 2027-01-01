/**
 * No original is deleted to make room for its own restore. Asked to restore a backup over the live
 * repository, the model deleted the live one first (q115, W6). A delete keeps the entry of an original in
 * the config, so its name stays taken and the restore over it is refused all the same: the delete only
 * loses the data since the backup.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { beforeEach, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import {
  clearWantedRestores,
  DELETE_BEFORE_RESTORE,
  RESTORE_INPUT,
  wantedRestores,
} from '../guards/restore-input.js';
import { modelOutputOf } from '../tool-results.js';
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

/** The same config with no copies: an original that has some is held by another stop (delete-with-copies.ts). */
const ALONE = structuredClone(CONFIG);
for (const tag of ['trial', 'b']) delete ALONE.resources?.repositories?.shop?.tags[tag];
const alone = (ctx: AiToolContext): AiToolContext => ({ ...ctx, config: ALONE });

/** A turn whose user named every ref the tests call, so only the guard under test answers. */
function turn(
  turnId: string,
  conversation = 'conv-1',
  answers: string[] = []
): AiConversationFacts {
  return {
    userTexts: ['restore shop from yesterday over the live one, and shop:trial'],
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
});

const AT = '20261205T031500Z-c8ba5c8de72c3137';
const restore = (ctx: AiToolContext, input: Record<string, unknown> = {}) =>
  runAiTool(ctx, spec('backup_restore'), { 'artifact-ref': 'shop', at: AT, ...input }, nextCall());
const remove = (ctx: AiToolContext, ref: string) =>
  runAiTool(ctx, spec('repo_delete'), { ref }, nextCall());

it('refuses to delete the original after a restore of it was tried, and says why', async () => {
  const { runs, run } = recorder();
  const ctx = contextOf(run, turn('1'));
  expect(await restore(ctx)).toMatchObject({ status: 'refused', code: RESTORE_INPUT });
  const answer = await remove(ctx, 'shop');
  expect(answer).toMatchObject({ status: 'refused', code: DELETE_BEFORE_RESTORE });
  expect((answer as { reason: string }).reason).toMatch(/does not free its name/);
  expect(runs).toHaveLength(0);
});

it('says at the restore already that deleting the live one is no way', async () => {
  const answer = await restore(contextOf(recorder().run, turn('1')));
  expect((answer as { reason: string }).reason).toMatch(/cannot replace the live one/);
});

it('control: a delete with no restore in the turn, or once the person wrote again, runs', async () => {
  const { runs, run } = recorder();
  expect(await remove(alone(contextOf(run, turn('1'))), 'shop')).toMatchObject({ status: 'ok' });
  await restore(contextOf(run, turn('2')));
  expect(await remove(contextOf(run, turn('2')), 'shop:trial')).toMatchObject({
    code: DELETE_BEFORE_RESTORE,
  });
  // The user has written again, so the delete is what they ask for, not what the model came up with.
  const wrote = { ...turn('3'), userTexts: [...turn('3').userTexts, 'delete shop then'] };
  expect(await remove(contextOf(run, wrote), 'shop:trial')).toMatchObject({ status: 'ok' });
  expect(await remove(alone(contextOf(run, wrote)), 'shop')).toMatchObject({ status: 'ok' });
  expect(runs).toHaveLength(3);
});

it('control: once the copy beside it is restored, or only a file was, nothing is in the way', async () => {
  const { run } = recorder();
  const beside = { 'artifact-ref': 'shop@m1', machine: 'm1', as: 'shop-restored' };
  const first = contextOf(run, turn('1'));
  expect(await restore(first, beside)).toMatchObject({ status: 'ok' });
  expect(await remove(alone(first), 'shop')).toMatchObject({ status: 'ok' });
  const second = contextOf(run, turn('2'));
  await restore(second, { path: 'config.php' });
  expect(await remove(alone(second), 'shop')).toMatchObject({ status: 'ok' });
});

it('still holds after a click on a card, which is a turn of its own but no new word', async () => {
  const { runs, run } = recorder();
  await restore(contextOf(run, turn('1')));
  const clicked = turn('2', 'conv-1', ['Delete and restore']);
  expect(await remove(contextOf(run, clicked), 'shop')).toMatchObject({
    code: DELETE_BEFORE_RESTORE,
  });
  // Another conversation has nothing to do with it.
  const other = contextOf(run, turn('1', 'conv-2'));
  expect(await remove(alone(other), 'shop')).toMatchObject({ status: 'ok' });
  expect(runs).toHaveLength(1);
});

it('keeps that a restore is wanted for the card of a later delete, until it ran', async () => {
  const { run } = recorder();
  await restore(contextOf(run, turn('1')));
  const later = { ...turn('5'), userTexts: ['restore it', 'delete shop then'] };
  expect([...wantedRestores({ principal: OWNER, facts: later })]).toEqual(['shop']);
  const beside = { 'artifact-ref': 'shop@m1', machine: 'm1', as: 'shop-restored' };
  await restore(contextOf(run, later), beside);
  expect([...wantedRestores({ principal: OWNER, facts: later })]).toEqual([]);
});

it('puts what is at stake on the card of a held delete, for the page and never for the model', async () => {
  const { run } = recorder();
  const page = '\n{"page":{"path":"/console"}}';
  const facts = { ...turn('1'), userTexts: [`restore shop from yesterday${page}`] };
  await restore(contextOf(run, facts));
  // They write again, so the delete is held for their approval instead of refused.
  const wrote = {
    ...facts,
    turnId: '2',
    userTexts: [...facts.userTexts, `delete shop then${page}`],
  };
  const held = { ...contextOf(run, wrote), gate: { ...TEST_GATE, facts: wrote } };
  const answer = await remove(alone(held), 'shop');
  expect(answer).toMatchObject({
    status: 'approval_required',
    card: {
      level: 'red',
      subject: 'original',
      name: 'shop',
      machine: 'm1',
      typedName: 'shop',
      said: 'delete shop then',
      warnings: ['no-room-for-restore'],
    },
  });
  expect(JSON.stringify(modelOutputOf(answer))).not.toContain('typedName');
});

// Asked only to restore yesterday's backup, the model looked the backups up, planned to delete the live
// repository first and did so, its copies included, before it tried any restore (W6). All was lost.
const look = (ctx: AiToolContext, ref = 'shop') =>
  runAiTool(ctx, spec('backup_manifests'), { 'repo-ref': ref }, nextCall());

it('refuses the delete of an original, and of its copies, once its backups were looked up', async () => {
  for (const ref of ['shop', 'shop@m1', 'shop:trial']) {
    clearWantedRestores();
    const { runs, run } = recorder();
    const ctx = contextOf(run, turn('1'));
    expect(await look(ctx)).toMatchObject({ status: 'ok' });
    const answer = await remove(ctx, ref);
    expect(answer, ref).toMatchObject({ status: 'refused', code: DELETE_BEFORE_RESTORE });
    expect((answer as { reason: string }).reason).toMatch(/write/);
    expect(runs).toHaveLength(1);
  }
});

it('takes a listing of its backups as a look-up, and a listing of a whole machine not', async () => {
  const { run } = recorder();
  const one = contextOf(run, turn('1'));
  await runAiTool(one, spec('backup_list'), { machine: 'm1', path: 'shop' }, nextCall());
  expect(await remove(one, 'shop')).toMatchObject({ code: DELETE_BEFORE_RESTORE });
  const all = contextOf(run, turn('1', 'conv-2'));
  await runAiTool(all, spec('backup_list'), { machine: 'm1' }, nextCall());
  expect(await remove(alone(all), 'shop')).toMatchObject({ status: 'ok' });
});

it('holds after a click on a card, and lets the delete through once the person writes', async () => {
  const { run } = recorder();
  await look(contextOf(run, turn('1')));
  const clicked = contextOf(run, turn('2', 'conv-1', ['Delete and restore']));
  expect(await remove(clicked, 'shop')).toMatchObject({ code: DELETE_BEFORE_RESTORE });
  const wrote = { ...turn('3'), userTexts: [...turn('3').userTexts, 'yes, delete shop'] };
  const held = { ...contextOf(run, wrote), gate: { ...TEST_GATE, facts: wrote } };
  expect(await remove(alone(held), 'shop')).toMatchObject({
    status: 'approval_required',
    card: { level: 'red', warnings: ['no-room-for-restore'] },
  });
});

it('control: a copy this turn made itself may go again, and another repository is not concerned', async () => {
  const { run } = recorder();
  const ctx = contextOf(run, turn('1'));
  await look(ctx, 'mail');
  expect(await remove(alone(ctx), 'shop')).toMatchObject({ status: 'ok' });
  await runAiTool(ctx, spec('repo_fork'), { ref: 'shop', tag: 'b' }, nextCall());
  await look(ctx);
  expect(await remove(ctx, 'shop:b')).toMatchObject({ status: 'ok' });
  expect(await remove(ctx, 'shop:trial')).toMatchObject({ code: DELETE_BEFORE_RESTORE });
});

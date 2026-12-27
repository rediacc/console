/** A chat's turn gets no record of deleted repositories, so nothing that decides by it runs or is asked about. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { type ChatToolHost, chatTools } from '../ai-chat-tools.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const REFUSED = /decides by the record of deleted repositories/;

/** Calls one chat tool on a slice with these pointers; what the gate was asked and the answer. */
async function call(name: string, input: Record<string, unknown>, pointers?: readonly string[]) {
  const config = {
    version: 1,
    resources: { machines: {}, repositories: {} },
  } as unknown as RdcConfig;
  if (pointers) {
    new SliceIntentRecorder(
      config,
      { storeId: 's', configId: 'c', teamId: null } as never,
      1,
      {} as never,
      new Set(pointers)
    );
  }
  const hold = vi.fn(() => Promise.reject(new Error('reached the gate')));
  const authorize = vi.fn(() => Promise.reject(new Error('reached the run')));
  const host = {
    deps: { authorize },
    gate: { takeGrant: () => undefined, hold },
    results: { list: () => [], get: () => undefined },
    session: {
      redactor: Object.assign(createRedactor(), { learn: () => undefined }),
      handle: { scope: { readOnly: false }, config, grantId: '', overrides: {}, principal: {} },
    },
    conversationId: 'c1',
    cancelJob: () => undefined,
  } as unknown as ChatToolHost;
  const answer = await Promise.resolve(
    chatTools(host)[name]?.execute?.(input, { toolCallId: 't1', messages: [] } as never)
  ).catch((error: unknown) => ({ status: 'went on', reason: String(error) }));
  return { answer: answer as { status: string; reason?: string }, hold, authorize };
}

const LIVE = ['/machines/m1', '/repositories/shop'] as const;
const JUDGES: [string, Record<string, unknown>][] = [
  ['config_prune', {}],
  ['machine_prune', { name: 'm1' }],
  ['repo_delete', { ref: 'shop:test', purge_backups: true }],
  ['repo_deleted_list', { machine: 'm1' }],
  ['repo_undelete', { name: 'old' }],
];

it.each(JUDGES)('refuses %s before anything is asked or run', async (name, input) => {
  const { answer, hold, authorize } = await call(name, input, LIVE);
  expect(answer).toMatchObject({ status: 'refused', code: 'POLICY_DENIED' });
  expect(answer.reason).toMatch(REFUSED);
  expect(answer.reason).toContain('in a terminal');
  expect(hold).not.toHaveBeenCalled();
  expect(authorize).not.toHaveBeenCalled();
});

it.each(JUDGES)('lets %s on when the slice carries the record', async (name, input) => {
  const { answer } = await call(name, input, [...LIVE, '/deletedRepositories']);
  expect(answer.reason ?? '').not.toMatch(REFUSED);
});

it('leaves a delete that keeps the backups, and a config that is no slice, alone', async () => {
  const kept = await call('repo_delete', { ref: 'shop:test' }, LIVE);
  expect(kept.answer.reason ?? '').not.toMatch(REFUSED);
  expect((await call('config_prune', {})).answer.reason ?? '').not.toMatch(REFUSED);
});

it.each([
  { spelled: { purge_backups: 'true' }, why: /has no purge_backups field/ },
  { spelled: { purge_backups: 1 }, why: /has no purge_backups field/ },
  { spelled: { purgeBackups: true }, why: /has no purgeBackups field/ },
  // Only this rule stops the option under its own name: without it the case goes red.
  { spelled: { 'purge-backups': true }, why: REFUSED },
])('lets no other spelling past: $spelled', async ({ spelled, why }) => {
  const { answer, hold, authorize } = await call('repo_delete', { ref: 'shop', ...spelled }, LIVE);
  expect(answer.status).toBe('refused');
  expect(answer.reason).toMatch(why);
  expect(hold).not.toHaveBeenCalled();
  expect(authorize).not.toHaveBeenCalled();
});

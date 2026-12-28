/**
 * `repo list` without a machine answers from the saved config (operator ruling of 2026-12-23): the real
 * command fails without one, and asking each of eight machines took most of a turn's steps.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { chatDescriptionOf } from '../config-answer.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { type AiToolContext, type AiToolRun, runAiTool } from '../tools.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

/** Every command allowed and grand repos permitted, so only the target slot can refuse. */
const ALLOW_ALL: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

const SHOP_GRAND = 'aaaaaaaa-1111-4111-8111-11111111111a';
const SHOP_TRIAL = 'bbbbbbbb-2222-4222-8222-22222222222b';

function config(policy: PolicyDocument = ALLOW_ALL): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000ce',
    version: 1,
    resources: {
      machines: {
        m1: { ip: '10.1.1.1', user: 'root', port: 22 },
        m2: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: {
            latest: { repositoryGuid: SHOP_GRAND },
            trial: { repositoryGuid: SHOP_TRIAL, grandGuid: SHOP_GRAND, parentGuid: SHOP_GRAND },
          },
        },
      },
    },
    encryption: { mode: 'plaintext' },
    policy,
  } as RdcConfig;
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

/**
 * An agent whose opt-ins name every repository these tests reach, so policy would allow (or ask to
 * confirm) any target. A `*` grand-repo opt-in from a grant row no longer covers the product AI
 * (decide() rule 5, operator ruling ASKED:2026-12-18T20:49Z), so each name is listed.
 */
function contextOf(run: AiToolContext['run']): AiToolContext {
  return {
    principal: OWNER,
    config: config(),
    run,
    gate: TEST_GATE,
    redactor: createRedactor(),
    agentGrant: {
      allowGrandRepos: ['shop', 'shop:trial', 'ghost', 'shop:nope', 'blog'],
      allowClusterOps: true,
    },
  };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const CALL = { toolCallId: 'call-1' };

it('lists every repository with its machine, and asks no machine', async () => {
  const { runs, run } = recorder();
  const answer = await runAiTool(contextOf(run), spec('repo_list'), {}, CALL);
  expect(runs).toHaveLength(0);
  expect(answer).toMatchObject({ status: 'ok', exitCode: 0 });
  const { output } = answer as { output: string };
  // The original goes by its bare name, as everywhere else in the chat; a fork keeps its tag.
  expect(output).toMatch(/^shop\t/m);
  expect(output).not.toContain('shop:latest');
  expect(output).toContain('shop:trial');
  expect(output).toContain('fork');
  expect(output).toContain('m1');
  // It must not pass for the live state.
  expect(output).toContain('saved config');
  expect(output).toMatch(/live state .*name a machine/);
});

it('control: with a machine the command runs there', async () => {
  const { runs, run } = recorder();
  await runAiTool(contextOf(run), spec('repo_list'), { machine: 'm1' }, CALL);
  expect(runs).toHaveLength(1);
});

it('control: a policy that does not allow the command refuses it here too', async () => {
  const { run } = recorder();
  const closed = config({ version: 1, defaults: { commands: { allow: ['machine *'] } } });
  const answer = await runAiTool(
    { ...contextOf(run), config: closed },
    spec('repo_list'),
    {},
    CALL
  );
  expect(answer).toMatchObject({ status: 'refused' });
  expect(JSON.stringify(answer)).not.toContain('trial');
});

it('offers the health check for a machine that has a problem, before the words of the command', () => {
  // Read as "for CI/CD pipelines" alone, it was never called when a machine had to be diagnosed (W2).
  const said = chatDescriptionOf({ name: 'machine_health', description: 'Check it for CI.' });
  expect(said).toMatch(/what is wrong with a machine/);
  expect(said.endsWith(' Check it for CI.')).toBe(true);
  expect(chatDescriptionOf({ name: 'machine_list', description: 'List.' })).toBe('List.');
});

it('says that a removed machine keeps running, and which tool destroys one', () => {
  // "Move everything off it and destroy it" ended in machine_remove: the rented server stayed (q109).
  const said = chatDescriptionOf({ name: 'machine_remove', description: 'Remove it.' });
  expect(said).toMatch(/keeps running.*machine_deprovision/);
  expect(said.endsWith(' Remove it.')).toBe(true);
});

it('says that a pushed copy is only a backup, and what makes it run there', () => {
  // The order for a copy that also runs on server-1 ended after the push, reported as done (W15b).
  const said = chatDescriptionOf({ name: 'repo_push', description: 'Push it.' });
  expect(said).toMatch(/^Leaves only a backup .*nothing runs there.*repo_fork with `to` and `up`/);
  // Named here, the restore made a new original of the copy, which the policy then refused.
  expect(said).not.toContain('backup_restore');
  expect(said.endsWith(' Push it.')).toBe(true);
});

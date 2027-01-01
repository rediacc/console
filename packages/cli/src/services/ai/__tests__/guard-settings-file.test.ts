/** The text of a file of passwords is not handed to the assistant when it asks for one with its tool. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { beforeEach, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { SETTINGS_FILE } from '../../redact/settings-files.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { type AiToolContext, runAiTool } from '../tools.js';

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
        tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      },
    },
  },
  encryption: { mode: 'plaintext' },
} as RdcConfig;

const OWNER = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
} as const;

beforeEach(() => clearTurnLedgers());

async function cat(input: Record<string, unknown>) {
  let ran = 0;
  const ctx: AiToolContext = {
    principal: OWNER,
    config: CONFIG,
    redactor: createRedactor(),
    gate: TEST_GATE,
    run: () => {
      ran += 1;
      const result = { success: true, exitCode: 0, durationMs: 1, stdout: 'TEXT' };
      return Promise.resolve({ stdout: 'TEXT', stderr: '', result });
    },
  };
  const tool = listProxyTools().find(({ name }) => name === 'repo_cat');
  if (!tool) throw new Error('no tool repo_cat');
  const answer = await runAiTool(ctx, tool, { ref: 'shop', ...input }, { toolCallId: 'c1' });
  return { answer, ran };
}

it('refuses it, reads nothing and leads the person to their terminal', async () => {
  const { answer, ran } = await cat({ remote_file: './config/../.env', head: 5 });
  expect(ran).toBe(0);
  expect(answer).toMatchObject({ status: 'refused', code: SETTINGS_FILE });
  expect(JSON.stringify(answer)).toContain('rdc repo cat shop');
});

it.each([
  { remote_file: '.env', stat: true },
  { remote_file: '.env.example' },
  { remote_file: 'compose.yml' },
])('runs %j', async (input) => {
  const { answer, ran } = await cat(input);
  expect(answer).toMatchObject({ status: 'ok' });
  expect(ran).toBe(1);
});

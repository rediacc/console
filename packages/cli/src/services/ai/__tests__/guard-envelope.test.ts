/**
 * The result envelope (GR5 of PLAN-sma-guardrails, Design 7): a state-changing command that printed
 * nothing is answered to the model with an envelope naming the command, the resolved target and the
 * exit code, one test per command the simulator found silent. Controls: a command that printed
 * something keeps its own output, and a read with no output gets no envelope.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { buildEnvelope, envelopeText } from '../guards/envelope.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { modelOutputOf } from '../tool-results.js';
import {
  type AiToolContext,
  type AiToolGate,
  type AiToolRun,
  runAiTool,
  toolResultEventOf,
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
        },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: OPEN,
} as RdcConfig;

let turns = 0;
/** A fresh turn per context, so the repeat guard never replays an earlier test's call. */
const freshFacts = (): AiConversationFacts => ({
  userTexts: ['work on shop:trial and machine m1'],
  answers: [],
  turnId: `t${++turns}`,
  requestIdOf: (id) => `conv:${id}`,
  now: () => 1_700_000_000_000,
});

function silent(printed = '', exitCode = 0) {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: exitCode === 0, exitCode, durationMs: 1 },
      stdout: printed,
      stderr: '',
    });
  };
  const gate: AiToolGate = { ...TEST_GATE, facts: freshFacts() };
  const ctx: AiToolContext = {
    principal: OWNER,
    config: CONFIG,
    run,
    gate,
    redactor: createRedactor(),
  };
  return { runs, ctx };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

/** What the model reads of one result: its output text. */
function modelText(result: unknown): string {
  const out = modelOutputOf(result) as { value: { output?: string } };
  return out.value.output ?? '';
}

let calls = 0;
const nextCall = () => ({ toolCallId: `env-${++calls}` });

describe('the result envelope', () => {
  it('builds the envelope from the command, the resolved target and the exit code', () => {
    const env = buildEnvelope({
      pathKey: 'repo up',
      target: { repo: { name: 'shop:trial', state: 'fork' }, machine: 'm1', isOpsVm: false },
      status: 'ok',
      exitCode: 0,
    });
    expect(env).toMatchObject({
      command: 'rdc repo up',
      target: { repo: 'shop:trial', repoState: 'fork', machine: 'm1' },
      outcome: 'ok',
      exitCode: 0,
      recoveryPoint: null,
      wayBack: null,
    });
    expect(envelopeText(env)).toContain('"exitCode": 0');
  });

  // Every command that runs as a job answers this way once its job outlives the watch, or when it was asked for in the background.
  it.each([
    ['repo_up', { ref: 'shop:trial' }, { success: true, exitCode: 0 }],
    ['repo_down', { ref: 'shop:trial' }, { success: true, exitCode: 0 }],
    ['machine_setup', { name: 'm1' }, { success: true, exitCode: 0 }],
    // rdc lost sight of the job, which is no failure of it.
    ['repo_up', { ref: 'shop:trial' }, { success: false, exitCode: 16, error: 'lost sight' }],
  ])(
    '%s: a job that goes on is told as running with its id, never as ended (%#)',
    async (tool, input, end) => {
      const { ctx } = silent();
      ctx.run = () =>
        Promise.resolve({
          result: { ...end, durationMs: 1, state: 'running', jobId: 'job-7' },
          stdout: '',
          stderr: '',
          machineName: 'm1',
        });
      const result = await runAiTool(ctx, spec(tool), { ...input }, nextCall());
      expect(result).toMatchObject({ status: 'running', job: { id: 'job-7', machine: 'm1' } });
      const read = JSON.stringify(modelOutputOf(result));
      expect(read).toContain('still runs as job job-7 on m1');
      expect(read).toContain('It has NOT ended');
      expect(read).not.toMatch(/ended ok|failed|exitCode|"status":"ok"/);
      expect(toolResultEventOf({ toolCallId: 'c', output: result })).toMatchObject({
        ok: false,
        running: true,
      });
      // Asked for once more in the same turn, it is not started a second time.
      const again = await runAiTool(ctx, spec(tool), { ...input }, nextCall());
      expect(again).toMatchObject({ status: 'refused', reason: expect.stringContaining('job-7') });
    }
  );

  it('gives the envelope to the model alone: the page hears that nothing was printed', async () => {
    const { ctx } = silent();
    const result = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(modelText(result)).toContain('printed nothing');
    expect(result).toMatchObject({ status: 'ok', raw: '' });
    expect(result).not.toHaveProperty('summary');
  });

  for (const [tool, input] of [
    ['repo_up', { ref: 'shop:trial' }],
    ['repo_down', { ref: 'shop:trial' }],
    ['repo_delete', { ref: 'shop:trial' }],
  ] as const) {
    it(`${tool}: empty stdout reaches the model as an envelope with the target and exit code`, async () => {
      const { runs, ctx } = silent();
      const result = await runAiTool(ctx, spec(tool), { ...input }, nextCall());
      // Some of these are held or refused by the mode and policy; a held call has no output to fill.
      if (result.status === 'refused' || result.status === 'approval_required') {
        expect(runs).toHaveLength(0);
        return;
      }
      const text = modelText(result);
      expect(text).toMatch(/exitCode\W+0/);
      expect(text).toContain('shop:trial');
      expect(text).toContain('printed nothing');
    });
  }

  it('a failed silent command names its exit code in the envelope', async () => {
    const { ctx } = silent('', 3);
    const result = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(result).toMatchObject({ status: 'failed', exitCode: 3 });
    expect(modelText(result)).toMatch(/exitCode\W+3/);
  });

  it('control: a command that printed something keeps its own output, with no envelope', async () => {
    const { ctx } = silent('{"ok":true}');
    const result = await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, nextCall());
    expect(result).toMatchObject({ status: 'ok' });
    expect(modelText(result)).toMatch(/ok\W+true/);
    expect(modelText(result)).not.toContain('printed nothing');
  });

  it('control: a read with no output gets no envelope', async () => {
    const { ctx } = silent();
    const result = await runAiTool(ctx, spec('repo_list'), { machine: 'm1' }, nextCall());
    expect(modelText(result)).not.toContain('printed nothing');
  });
});

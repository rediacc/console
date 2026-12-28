/**
 * An AI tool call is held to the CLI contract and to the session config before anything is shown
 * or run (tools.ts `prepareCall`, config-refs.ts): a value outside an option's choices, a mandatory
 * option left out, a value that breaks its format, and a machine or repository the config does not
 * hold are refused with a reason naming what is valid, so no run, approval card or suggestion
 * button carries them. Each class has a control that the corrected call passes the same check.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { LISTED_NAMES_MAX } from '../config-refs.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { checkSuggestions, SuggestionBudget } from '../suggest.js';
import {
  type AiToolContext,
  type AiToolRun,
  type AiToolSpec,
  COMMAND_REJECTED,
  checkedCommandOf,
  runAiTool,
} from '../tools.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

/** Every command allowed and grand repos permitted, so only the checks under test can refuse. */
const ALLOW_ALL: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

function configWith(machines: string[] = ['m1', 'm2']): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cd',
    version: 1,
    resources: {
      machines: Object.fromEntries(
        machines.map((name) => [name, { ip: '10.1.1.1', user: 'root', port: 22 }])
      ),
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: {
            latest: {
              repositoryGuid: '11111111-1111-4111-8111-111111111111',
              credential: 'secret-credential-value',
            },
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
    policy: ALLOW_ALL,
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

function contextOf(run: AiToolContext['run'], config = configWith()): AiToolContext {
  return { principal: OWNER, config, run, gate: TEST_GATE, redactor: createRedactor() };
}

function spec(name: string): AiToolSpec {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const CALL = { toolCallId: 'call-1' };

describe('a tool call with a value the contract refuses', () => {
  const cases: [string, string, Record<string, unknown>, RegExp, Record<string, unknown>][] = [
    [
      'a choice outside the set',
      'repo_pull',
      { ref: 'shop:trial', strategy: 'fastest' },
      /^--strategy takes one of: auto, physical, shared\. "fastest" is not one of them\.$/,
      { ref: 'shop:trial', strategy: 'shared' },
    ],
    [
      'a mandatory option left out',
      'repo_fork',
      { ref: 'shop:trial' },
      /^"rdc repo fork" needs --tag <value>\.$/,
      { ref: 'shop:trial', tag: 't2' },
    ],
    [
      'a size that breaks its format',
      'repo_create',
      { name: 'blog', machine: 'm1', size: 'ten gigs' },
      /^--size takes a size such as 20G/,
      { name: 'blog', machine: 'm1', size: '10G' },
    ],
  ];

  it.each(cases)(
    '%s is refused and nothing runs; the corrected call passes (control)',
    async (_label, tool, bad, reason, good) => {
      const { runs, run } = recorder();
      const refused = await runAiTool(contextOf(run), spec(tool), bad, CALL);
      expect(refused).toMatchObject({ status: 'refused', code: COMMAND_REJECTED });
      expect((refused as { reason: string }).reason).toMatch(reason);
      expect(runs).toHaveLength(0);
      expect(checkedCommandOf(spec(tool), bad)).toEqual({
        reason: (refused as { reason: string }).reason,
      });

      // Policy is a later, separate gate (a grand create needs a grant), so the control is the check itself.
      expect(checkedCommandOf(spec(tool), good, configWith())).toHaveProperty('command');
    }
  );
});

describe('a tool call naming a resource the session config does not hold', () => {
  it('refuses an unknown machine, listing the machines by name, and runs nothing', async () => {
    const { runs, run } = recorder();
    const result = await runAiTool(contextOf(run), spec('repo_list'), { machine: 'm9' }, CALL);
    expect(result).toEqual({
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: 'There is no machine "m9" in this config. The machines in this config: m1, m2.',
    });
    expect(runs).toHaveLength(0);
  });

  it('refuses an unknown repository, listing names only and never a record field', async () => {
    const { runs, run } = recorder();
    // A grand-repo opt-in naming the repo lets policy allow the call, so the refusal is the unknown name's own (a "*" opt-in from a grant row no longer covers the product AI: decide() rule 5, ASKED:2026-12-18T20:49Z).
    const ctx = {
      ...contextOf(run),
      agentGrant: { allowGrandRepos: ['shpo'], allowClusterOps: false },
    };
    const result = await runAiTool(ctx, spec('repo_up'), { ref: 'shpo' }, CALL);
    expect(result).toEqual({
      status: 'refused',
      code: COMMAND_REJECTED,
      reason:
        'There is no repository "shpo" in this config. The repositories in this config: shop:latest, shop:trial.',
    });
    expect(JSON.stringify(result)).not.toContain('secret-credential-value');
    expect(JSON.stringify(result)).not.toContain('11111111');
    expect(runs).toHaveLength(0);
  });

  it('keeps the decision code of a policy refusal on an unknown repository, and still names the repositories', async () => {
    const { runs, run } = recorder();
    // No opt-in: decide() refuses an unresolved target for the agent, and that code is the answer (the parity table's null-agent-unresolved-no-optin row).
    const result = await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shpo' }, CALL);
    expect(result).toMatchObject({ status: 'refused', code: 'AGENT_OPT_IN_MISSING' });
    expect((result as { reason: string }).reason).toContain(
      'There is no repository "shpo" in this config. The repositories in this config: shop:latest, shop:trial.'
    );
    expect(runs).toHaveLength(0);
  });

  it('refuses an unknown tag of a known family, and a ref placed on an unknown machine option', async () => {
    const { run } = recorder();
    expect(
      await runAiTool(contextOf(run), spec('repo_up'), { ref: 'shop:nope' }, CALL)
    ).toMatchObject({ status: 'refused', reason: expect.stringMatching(/"shop:nope"/) });
    expect(
      await runAiTool(contextOf(run), spec('repo_create'), { name: 'blog', machine: 'mX' }, CALL)
    ).toMatchObject({ status: 'refused', reason: expect.stringMatching(/no machine "mX"/) });
  });

  it('control: a known machine, a bare name, a fork key and a new repo name pass', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run);
    expect(await runAiTool(ctx, spec('repo_list'), { machine: 'm2' }, CALL)).toMatchObject({
      status: 'ok',
    });
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, CALL)).toMatchObject({
      status: 'ok',
    });
    expect(runs).toHaveLength(2);
    // `repo create` names a repo the config does not hold yet; only its machine is checked.
    expect(
      checkedCommandOf(spec('repo_create'), { name: 'blog', machine: 'm1' }, configWith())
    ).toHaveProperty('command');
    // A bare name resolves to the family's grand, as configService.getRepository does.
    expect(checkedCommandOf(spec('repo_status'), { ref: 'shop' }, configWith())).toHaveProperty(
      'command'
    );
  });

  it('control: repo pull and a GUID ref may name a repository the config does not hold', () => {
    const config = configWith();
    expect(checkedCommandOf(spec('repo_pull'), { ref: 'restored' }, config)).toHaveProperty(
      'command'
    );
    expect(
      checkedCommandOf(spec('repo_status'), { ref: '33333333-3333-4333-8333-333333333333' }, config)
    ).toHaveProperty('command');
  });

  it('caps the listed names', () => {
    const many = Array.from(
      { length: LISTED_NAMES_MAX + 5 },
      (_, i) => `m${String(i).padStart(3, '0')}`
    );
    const checked = checkedCommandOf(spec('repo_list'), { machine: 'zz' }, configWith(many));
    expect(checked).toHaveProperty('reason');
    expect((checked as { reason: string }).reason).toMatch(/ and 5 more\.$/);
  });
});

describe('a suggested command', () => {
  const unknownRepo = { suggestions: [{ tool: 'repo_up', input: { ref: 'shpo' } }] };
  const badChoice = {
    suggestions: [{ tool: 'repo_pull', input: { ref: 'shop', strategy: 'fastest' } }],
  };

  it('naming a repository the session config does not hold is not shown', () => {
    const admitted = new SuggestionBudget(() => configWith()).admit('call-1', unknownRepo);
    expect(admitted.shown).toHaveLength(0);
    expect(admitted.rejected[0]?.reason).toMatch(/^There is no repository "shpo" in this config\./);
    expect(checkSuggestions(unknownRepo, configWith()).valid).toHaveLength(0);
  });

  it('with a value outside an option choices is not shown, with or without a config', () => {
    expect(checkSuggestions(badChoice).rejected[0]?.reason).toMatch(/^--strategy takes one of/);
    expect(checkSuggestions(badChoice, configWith()).valid).toHaveLength(0);
  });

  it('control: the same suggestion is shown for a known repository, and without a config', () => {
    const known = { suggestions: [{ tool: 'repo_up', input: { ref: 'shop:trial' } }] };
    expect(new SuggestionBudget(() => configWith()).admit('call-1', known).shown).toHaveLength(1);
    expect(new SuggestionBudget().admit('call-1', unknownRepo).shown).toHaveLength(1);
  });
});

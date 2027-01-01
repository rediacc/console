/**
 * Fail-closed target resolution (GR3 of PLAN-sma-security-first, Design 3 of PLAN-sma-guardrails,
 * finding H1 in the private program record): a state-changing call whose repo, artifact or machine
 * field does not parse and resolve to exactly one config entry is refused before `decide()`, so no
 * approval card, grant or run ever carries it. Reads keep today's behaviour.
 *
 * The spellings below are swept as a class (wildcards, globs, case, whitespace, empty and partial
 * refs, the reserved tag, a second place, look-alike letters, control characters, GUIDs the config
 * does not hold, non-string values), each against `repo delete`, `repo up` and `machine
 * deprovision` where the field applies. Every refusal is checked to have dispatched nothing; each
 * class has a control that the well-formed call passes the target slot.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { isStateChanging, unresolvedTargetProblem } from '../config-refs.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { GUARD_MODULES } from '../guards/registry.js';
import { TARGET_UNRESOLVED, targetGuard } from '../guards/target.js';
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
const ABSENT_GUID = '33333333-3333-4333-8333-333333333333';

function config(): RdcConfig {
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

/** Spellings of a repository ref that do not parse, or parse but name no single config entry. */
const BAD_REFS: [string, unknown][] = [
  ['a wildcard', '*'],
  ['a glob', 'shop*'],
  ['a regex-like', 'sh.p'],
  ['an upper-case name', 'Shop'],
  ['a leading space', ' shop'],
  ['a trailing space', 'shop '],
  ['a trailing newline', 'shop\n'],
  ['a control character', 'sh\u0000op'],
  ['an empty string', ''],
  ['an empty tag', 'shop:'],
  ['an empty name', ':trial'],
  ['an empty place', 'shop@'],
  ['a place alone', '@m1'],
  ['the reserved tag written out', 'shop:base'],
  ['two places', 'shop:trial@m1@m2'],
  ['two tags', 'shop:trial:x'],
  ['a path', '../shop'],
  ['a look-alike letter', 'ѕhop'],
  ['a place the config does not hold', 'shop@m9'],
  ['a GUID the config does not hold', ABSENT_GUID],
  ['an upper-case spelling of a held GUID', SHOP_GRAND.toUpperCase()],
];

/** Spellings of a machine name that name no config machine: exact key match only, before any card. */
const BAD_MACHINES: [string, unknown][] = [
  ['a wildcard', '*'],
  ['a glob', 'm*'],
  ['an upper-case name', 'M1'],
  ['a leading space', ' m1'],
  ['an empty string', ''],
  ['a ref-shaped name', 'm1@m2'],
];

async function refusedBeforeAnyCard(tool: string, input: Record<string, unknown>) {
  const { runs, run } = recorder();
  const result = await runAiTool(contextOf(run), spec(tool), input, CALL);
  expect(result.status).toBe('refused');
  expect(result).toMatchObject({ code: TARGET_UNRESOLVED });
  expect(runs).toHaveLength(0);
  return result as { reason: string };
}

describe('a state-changing call whose target does not parse and resolve to one config entry', () => {
  it.each(BAD_REFS)('repo delete with %s is refused before any card', async (_label, ref) => {
    await refusedBeforeAnyCard('repo_delete', { ref });
  });

  it.each(BAD_REFS)('repo up with %s is refused before any card', async (_label, ref) => {
    await refusedBeforeAnyCard('repo_up', { ref });
  });

  it('machine deprovision of an empty machine name is refused before any card (it ran before)', async () => {
    await refusedBeforeAnyCard('machine_deprovision', { name: '' });
    await refusedBeforeAnyCard('repo_create', { name: 'blog', machine: '' });
  });

  it.each(BAD_MACHINES)(
    'machine deprovision and repo create on %s are refused before any card',
    async (_label, machine) => {
      for (const [tool, input] of [
        ['machine_deprovision', { name: machine }],
        ['repo_create', { name: 'blog', machine }],
      ] as const) {
        const { runs, run } = recorder();
        const result = await runAiTool(contextOf(run), spec(tool), input, CALL);
        expect(result.status).toBe('refused');
        expect(runs).toHaveLength(0);
      }
    }
  );

  it('a well-formed name the config does not hold is refused inside decide(), before any card', async () => {
    const cases: [string, Record<string, unknown>][] = [
      ['machine_deprovision', { name: 'm9' }],
      ['repo_create', { name: 'blog', machine: 'm9' }],
      ['repo_delete', { ref: 'ghost' }],
      ['repo_up', { ref: 'shop:nope' }],
    ];
    for (const [tool, input] of cases) {
      const { runs, run } = recorder();
      const result = await runAiTool(contextOf(run), spec(tool), input, CALL);
      expect(result).toMatchObject({ status: 'refused', code: 'COMMAND_REJECTED' });
      expect(runs).toHaveLength(0);
    }
  });

  it('a list in a target field is refused and nothing runs', async () => {
    for (const ref of [['*'], [''], ['shop:trial', '*']]) {
      const { runs, run } = recorder();
      const result = await runAiTool(contextOf(run), spec('repo_delete'), { ref }, CALL);
      expect(result.status).toBe('refused');
      expect(runs).toHaveLength(0);
    }
  });

  it('a backup restore whose artifact names no config repository, or does not parse, is refused', async () => {
    for (const artifact of ['*', 'ghost@m1', 'shop@m9', 'Shop@m1', ABSENT_GUID]) {
      await refusedBeforeAnyCard('backup_restore', { 'artifact-ref': artifact, machine: 'm1' });
    }
  });

  it('the refusal names the field, the value and the grammar, and lists names only', async () => {
    const { reason } = await refusedBeforeAnyCard('repo_delete', { ref: '*' });
    expect(reason).toMatch(/"\*"/);
    expect(reason).toMatch(/repo\[:tag\]\[@machine\]/);
    expect(reason).not.toContain(SHOP_GRAND);
  });
});

describe('control: a well-formed target passes the target slot', () => {
  it('a fork key, a bare grand name, a held GUID and a held place pass the slot', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run);
    for (const ref of ['shop:trial', 'shop:trial@m1']) {
      expect(await runAiTool(ctx, spec('repo_delete'), { ref }, CALL)).toMatchObject({
        status: 'ok',
      });
    }
    // The grand: decide() asks for confirmation (an approval card), which the target slot did not pre-empt.
    expect(await runAiTool(ctx, spec('repo_delete'), { ref: 'shop' }, CALL)).toMatchObject({
      status: 'approval_required',
    });
    expect(await runAiTool(ctx, spec('repo_up'), { ref: 'shop:trial' }, CALL)).toMatchObject({
      status: 'ok',
    });
    expect(
      await runAiTool(ctx, spec('repo_create'), { name: 'blog', machine: 'm2' }, CALL)
    ).not.toMatchObject({ code: TARGET_UNRESOLVED });
    // A GUID one record carries passes the slot; decide() then judges the target as it does today.
    expect(await runAiTool(ctx, spec('repo_delete'), { ref: SHOP_TRIAL }, CALL)).not.toMatchObject({
      code: TARGET_UNRESOLVED,
    });
    expect(runs.length).toBeGreaterThanOrEqual(3);
  });

  it('machine deprovision of a held machine passes the target slot', () => {
    const entry = getCommand('machine deprovision');
    if (!entry) throw new Error('machine deprovision is not in the contract');
    expect(unresolvedTargetProblem(entry, {}, { name: 'm2' }, config())).toBeUndefined();
  });

  it('a backup restore whose artifact names a held repository on a held machine passes', () => {
    const entry = getCommand('backup restore');
    if (!entry) throw new Error('backup restore is not in the contract');
    expect(
      unresolvedTargetProblem(entry, { machine: 'm1' }, { 'artifact-ref': 'shop@m1' }, config())
    ).toBeUndefined();
  });

  it('repo pull may still name a repository the config does not hold, by name or GUID, but never an unparseable one', () => {
    const entry = getCommand('repo pull');
    if (!entry) throw new Error('repo pull is not in the contract');
    expect(unresolvedTargetProblem(entry, {}, { ref: 'restored' }, config())).toBeUndefined();
    expect(unresolvedTargetProblem(entry, {}, { ref: ABSENT_GUID }, config())).toBeUndefined();
    expect(unresolvedTargetProblem(entry, {}, { ref: '*' }, config())).toMatch(/"\*"/);
  });
});

describe('reads keep today behaviour', () => {
  it('repo list with no ref runs', async () => {
    const { runs, run } = recorder();
    expect(
      await runAiTool(contextOf(run), spec('repo_list'), { machine: 'm1' }, CALL)
    ).toMatchObject({
      status: 'ok',
    });
    expect(runs).toHaveLength(1);
  });

  it('a read with an unparseable ref is not refused by the target slot', async () => {
    const { run } = recorder();
    const result = await runAiTool(contextOf(run), spec('repo_status'), { ref: '*' }, CALL);
    expect(result).not.toMatchObject({ code: TARGET_UNRESOLVED });
  });

  it('reads are not state-changing; deletes, ups and deprovisions are', () => {
    const of = (path: string) => {
      const entry = getCommand(path);
      if (!entry) throw new Error(`${path} is not in the contract`);
      return entry;
    };
    expect(isStateChanging(of('repo list'))).toBe(false);
    expect(isStateChanging(of('repo status'))).toBe(false);
    expect(isStateChanging(of('repo delete'))).toBe(true);
    expect(isStateChanging(of('repo up'))).toBe(true);
    expect(isStateChanging(of('machine deprovision'))).toBe(true);
  });
});

describe('the target slot', () => {
  it('is the module registry.ts places in the target slot', () => {
    expect(GUARD_MODULES.target).toBe(targetGuard);
    expect(targetGuard.slot).toBe('target');
  });
});

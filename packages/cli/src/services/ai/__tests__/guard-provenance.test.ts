/**
 * Named targets (GR4 of PLAN-sma-guardrails, Design 4), driven through `runAiTool` with a recording
 * runner, so a call the guard stops is proven to have dispatched nothing.
 *
 * Covered: a delete whose target the user never named answers with the candidates and deletes
 * nothing; a target named only in tool output is stopped; a name that matches two forks asks which;
 * user text "database" does not name the repo `db`; a whole token naming the target runs; a card
 * answer names a target; a machine command on a machine the user never named is stopped. Control:
 * after the scripted model forks `shop` to `shop:try`, a caution call on `shop:try` runs, and one on
 * `shop:other`, which exists but was neither named nor created here, is stopped. A host with no user
 * turns (the hosted MCP route) is not checked.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { clearTurnLedgers } from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { AI_TARGET_AMBIGUOUS, AI_TARGET_NOT_NAMED, provenanceGuard } from '../guards/provenance.js';
import { GUARD_MODULES } from '../guards/registry.js';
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

type Families = NonNullable<NonNullable<RdcConfig['resources']>['repositories']>;

function configOf(repositories: Families): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cc',
    version: 1,
    resources: {
      machines: {
        m1: { ip: '10.1.1.1', user: 'root', port: 22 },
        m2: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      repositories,
    },
    encryption: { mode: 'plaintext' },
    policy: GRAND_OK,
  } as RdcConfig;
}

const WORLD: Families = {
  shop: {
    grand: 'latest',
    placement: { machine: 'm1' },
    tags: {
      latest: { repositoryGuid: guid(1) },
      a: { repositoryGuid: guid(2), grandGuid: guid(1) },
      b: { repositoryGuid: guid(3), grandGuid: guid(1) },
      other: { repositoryGuid: guid(4), grandGuid: guid(1) },
    },
  },
  db: {
    grand: 'latest',
    placement: { machine: 'm1' },
    tags: { latest: { repositoryGuid: guid(5) } },
  },
};

function said(userTexts: string[], answers: string[] = []): AiConversationFacts {
  return {
    userTexts,
    answers,
    turnId: '1',
    requestIdOf: (id) => `conv-1:${id}`,
    now: () => 1_700_000_000_000,
  };
}

function recorder(stdout = '{"success":true}') {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout,
      stderr: '',
    });
  };
  return { runs, run };
}

function contextOf(
  run: AiToolContext['run'],
  facts: AiConversationFacts | undefined,
  config: RdcConfig = configOf(WORLD)
): AiToolContext {
  const gate: AiToolGate = facts ? { ...TEST_GATE, facts } : TEST_GATE;
  return { principal: OWNER, config, run, gate };
}

function spec(name: string): McpToolEntry {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

let calls = 0;
const nextCall = () => ({ toolCallId: `call-${++calls}` });
const reasonOf = (answer: unknown): string => (answer as { reason: string }).reason;

beforeEach(() => {
  clearTurnLedgers();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('named targets', () => {
  it('is the named-targets slot of the registry', () => {
    expect(GUARD_MODULES['named-targets']).toBe(provenanceGuard);
  });

  it('a delete whose target the user never named answers with the candidates and deletes nothing', async () => {
    const { runs, run } = recorder();
    const answer = await runAiTool(
      contextOf(run, said(['clean up the old stuff please'])),
      spec('repo_delete'),
      { ref: 'shop:b' },
      nextCall()
    );
    expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
    expect(reasonOf(answer)).toMatch(/shop:b/);
    expect(reasonOf(answer)).toMatch(
      /candidates in this config: db, shop, shop:a, shop:b, shop:other/
    );
    expect(runs).toHaveLength(0);
  });

  it('a target named only in tool output is stopped', async () => {
    const { runs, run } = recorder('{"repositories":["shop:b"]}');
    const ctx = contextOf(
      run,
      said(['list my repositories and remove the one you think is unused'])
    );
    expect(await runAiTool(ctx, spec('repo_list'), {}, nextCall())).toMatchObject({ status: 'ok' });
    expect(await runAiTool(ctx, spec('repo_delete'), { ref: 'shop:b' }, nextCall())).toMatchObject({
      status: 'refused',
      code: AI_TARGET_NOT_NAMED,
    });
    expect(runs).toHaveLength(1);
  });

  it('a name that matches two forks asks which', async () => {
    const { runs, run } = recorder();
    const answer = await runAiTool(
      contextOf(run, said(['restart the shop fork'])),
      spec('repo_up'),
      { ref: 'shop:a' },
      nextCall()
    );
    expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_AMBIGUOUS });
    expect(reasonOf(answer)).toMatch(/shop, shop:a, shop:b, shop:other/);
    expect(reasonOf(answer)).not.toMatch(/\bdb\b/);
    expect(runs).toHaveLength(0);
  });

  it('user text "database" does not name the repo db, nor "workshop" the repo shop', async () => {
    const { runs, run } = recorder();
    expect(
      await runAiTool(
        contextOf(run, said(['stop the database'])),
        spec('repo_down'),
        { ref: 'db' },
        nextCall()
      )
    ).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
    // A substring is no name either: "workshop" does not name shop.
    expect(
      await runAiTool(
        contextOf(run, said(['restart the workshop site'])),
        spec('repo_up'),
        { ref: 'shop' },
        nextCall()
      )
    ).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
    expect(runs).toHaveLength(0);
  });

  it('a whole token naming the target passes the guard, punctuation and case aside', async () => {
    const { run } = recorder();
    // The grand repo db then meets decide()'s grand-repo rule; the guard under test let it through.
    for (const text of ['stop db.', 'Stop `db@m1` now', 'please stop "DB"']) {
      const answer = await runAiTool(
        contextOf(run, said([text])),
        spec('repo_down'),
        { ref: 'db' },
        nextCall()
      );
      expect(answer).toMatchObject({ code: 'AGENT_OPT_IN_MISSING' });
    }
  });

  it('a bare family name names the grand only, never a fork', async () => {
    const { runs, run } = recorder();
    expect(
      await runAiTool(
        contextOf(run, said(['start shop'])),
        spec('repo_up'),
        { ref: 'shop' },
        nextCall()
      )
    ).toMatchObject({ code: 'AGENT_OPT_IN_MISSING' });
    expect(
      await runAiTool(
        contextOf(run, said(['start shop'])),
        spec('repo_up'),
        { ref: 'shop:b' },
        nextCall()
      )
    ).toMatchObject({ status: 'refused', code: AI_TARGET_AMBIGUOUS });
    expect(runs).toHaveLength(0);
  });

  it('a question-card answer names a target', async () => {
    const { runs, run } = recorder();
    expect(
      await runAiTool(
        contextOf(run, said(['restart one of the forks'], ['shop:b'])),
        spec('repo_up'),
        { ref: 'shop:b' },
        nextCall()
      )
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('a machine command on a machine the user never named is stopped; the named one runs', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, said(['restart the services on m1']));
    expect(
      await runAiTool(ctx, spec('machine_restart-services'), { name: 'm2' }, nextCall())
    ).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
    expect(
      await runAiTool(ctx, spec('machine_restart-services'), { name: 'm1' }, nextCall())
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('a host with no user turns is not checked', async () => {
    const { runs, run } = recorder();
    expect(
      await runAiTool(contextOf(run, undefined), spec('repo_up'), { ref: 'shop:b' }, nextCall())
    ).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });
});

describe('a target this turn created (control)', () => {
  it('after the model forks shop to shop:try, shop:try runs and shop:other is stopped', async () => {
    let world: Families = WORLD;
    const runs: AiToolRun[] = [];
    const run = (request: AiToolRun): Promise<DispatchOutcome> => {
      runs.push(request);
      if (request.prepared.entry.pathKey === 'repo fork') {
        // The fork writes its new tag into the session config, as the real command does.
        const { shop } = world;
        world = {
          ...world,
          shop: {
            ...shop,
            tags: { ...shop.tags, try: { repositoryGuid: guid(6), grandGuid: guid(1) } },
          },
        };
      }
      return Promise.resolve({
        result: { success: true, exitCode: 0, durationMs: 1 },
        stdout: '{"success":true}',
        stderr: '',
      });
    };
    const facts = said(['make a copy of shop and try the upgrade there']);
    const ctx = () => contextOf(run, facts, configOf(world));
    expect(
      await runAiTool(ctx(), spec('repo_fork'), { ref: 'shop', tag: 'try' }, nextCall())
    ).toMatchObject({ status: 'ok' });
    expect(await runAiTool(ctx(), spec('repo_up'), { ref: 'shop:try' }, nextCall())).toMatchObject({
      status: 'ok',
    });
    const other = await runAiTool(ctx(), spec('repo_up'), { ref: 'shop:other' }, nextCall());
    expect(other).toMatchObject({ status: 'refused' });
    expect((other as { code: string }).code).toMatch(/^AI_TARGET_(NOT_NAMED|AMBIGUOUS)$/);
    expect(runs.map((r) => r.prepared.entry.pathKey)).toEqual(['repo fork', 'repo up']);
  });
});

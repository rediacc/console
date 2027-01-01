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
 * turns (the hosted MCP route) is not checked. The executor's question card: an unnamed target, an
 * ambiguous name, a lone candidate and an unnamed machine each hand the chat host a card that passes
 * the card schema and lists the candidates; with no card host, or a candidate no card can carry, the
 * refusal tells the model to ask, and a named target or another slot's stop asks nothing (controls).
 */

import { type AiQuestion, AiQuestionsSchema } from '@rediacc/shared/ai/question';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { clearAskedDeletes } from '../guards/delete-with-copies.js';
import { clearTurnLedgers, createdRefOf, MAKES_RESOURCE } from '../guards/ledger.js';
import { type AiConversationFacts, TEST_GATE } from '../guards/pipeline.js';
import { AI_TARGET_AMBIGUOUS, AI_TARGET_NOT_NAMED, provenanceGuard } from '../guards/provenance.js';
import { GUARD_MODULES } from '../guards/registry.js';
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
      a: { repositoryGuid: guid(2), grandGuid: guid(1), parentGuid: guid(1) },
      b: { repositoryGuid: guid(3), grandGuid: guid(1), parentGuid: guid(1) },
      other: { repositoryGuid: guid(4), grandGuid: guid(1), parentGuid: guid(1) },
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
  return { principal: OWNER, config, run, gate, redactor: createRedactor() };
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
  clearAskedDeletes();
  clearWantedRestores();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('a fork on another machine counts as made under the name that the command gives it', () => {
  const made = (params: Record<string, unknown>) =>
    createdRefOf({
      entry: { pathKey: 'repo fork' },
      command: { positionals: { ref: 'shop' }, params },
    } as unknown as Parameters<typeof createdRefOf>[0]);
  expect(made({ tag: 'try', to: 'm2' })).toBe('shop-m2:try');
  expect(made({ tag: 'try' })).toBe('shop:try');
});

describe('a command that makes something', () => {
  const machine = (name: string) => ({ name, ip: '10.9.9.9', user: 'root' });

  it('never asks which existing one is meant, for a name that no config holds', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, said(['add a new server please']));
    await runAiTool(ctx, spec('machine_add'), machine('linode-interim'), nextCall());
    expect(runs).toHaveLength(1);
    // The config holds it now, and it can be worked on in the same turn without a question.
    const config = configOf(WORLD);
    const machines = {
      ...config.resources?.machines,
      'linode-interim': { ip: '10.9.9.9', user: 'root' },
    };
    const after = { ...config, resources: { ...config.resources, machines } } as RdcConfig;
    const then = contextOf(run, said(['add a new server please']), after);
    await runAiTool(then, spec('machine_setup'), { name: 'linode-interim' }, nextCall());
    expect(runs).toHaveLength(2);
  });

  it('asks as always for a name that the config holds', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, said(['add a new server please']));
    const answer = await runAiTool(ctx, spec('machine_add'), machine('m1'), nextCall());
    expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
    expect(runs).toHaveLength(0);
  });

  it('is on the list, for every such command that this check could stop', () => {
    const makes = CLI_CONTRACT.commands.filter(
      ({ domain, path, severity, createsGrand }) =>
        ['machine', 'cluster', 'datastore'].includes(domain) &&
        path.length === 2 &&
        /^(?:add|create|import|init|new|provision|register)$/.test(path.at(-1) ?? '') &&
        severity !== 'none' &&
        !createsGrand
    );
    expect(new Set(makes.map(({ pathKey }) => pathKey))).toEqual(new Set(MAKES_RESOURCE.keys()));
    for (const { pathKey, positionals } of makes) {
      expect(positionals.map(({ name }) => name)).toContain(MAKES_RESOURCE.get(pathKey));
    }
  });
});

describe('a form that the user sent', () => {
  const form = (names: Record<string, string[]>): AiConversationFacts => ({
    ...said(['set up a server']),
    submittedFor: (toolCallId) => names[toolCallId] ?? [],
  });

  it('names its targets for its own commands and for no other call', async () => {
    const { runs, run } = recorder();
    const ctx = contextOf(run, form({ f1_form0: ['m1'] }));
    await runAiTool(ctx, spec('machine_setup'), { name: 'm1' }, { toolCallId: 'f1_form0' });
    expect(runs).toHaveLength(1);
    const other = await runAiTool(ctx, spec('machine_setup'), { name: 'm1' }, nextCall());
    expect(other).toMatchObject({ code: AI_TARGET_NOT_NAMED });
    const wrong = { toolCallId: 'f1_form0' };
    expect(await runAiTool(ctx, spec('machine_setup'), { name: 'm2' }, wrong)).toMatchObject({
      code: AI_TARGET_NOT_NAMED,
    });
    expect(runs).toHaveLength(1);
  });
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
    expect(await runAiTool(ctx, spec('repo_list'), { machine: 'm1' }, nextCall())).toMatchObject({
      status: 'ok',
    });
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
            tags: {
              ...shop.tags,
              try: { repositoryGuid: guid(6), grandGuid: guid(1), parentGuid: guid(1) },
            },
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

  it('a page that was only open names no fork to delete; an attached fork is named', async () => {
    const sent = (data: object) => said([`Delete it.\n${JSON.stringify(data)}`]);
    const open = recorder();
    const asked = await runAiTool(
      contextOf(open.run, sent({ page: '/account/console/repos/shop:a' })),
      spec('repo_delete'),
      { ref: 'shop:a' },
      nextCall()
    );
    expect(asked).toMatchObject({ status: 'refused' });
    expect(open.runs).toHaveLength(0);
    const chip = { kind: 'repo', ref: { repo: 'shop:a', machine: 'm1' }, page: '/x' };
    const named = await runAiTool(
      contextOf(recorder().run, sent({ context: chip, contexts: [chip] })),
      spec('repo_delete'),
      { ref: 'shop:a' },
      nextCall()
    );
    expect((named as { code?: string }).code ?? '').not.toMatch(/^AI_TARGET_/);
  });

  describe('a name a call creates', () => {
    const restore = (as: string) => ({
      'artifact-ref': 'shop@m1',
      at: '20261205T030000Z-ae65c04967f9b48e',
      as,
      machine: 'm1',
    });

    it('needs no naming: it is in no config, so nobody could have named it', async () => {
      const { run } = recorder();
      const answer = await runAiTool(
        contextOf(run, said(["get me yesterday's shop beside the live one"])),
        spec('backup_restore'),
        restore('shop-yesterday'),
        nextCall()
      );
      expect((answer as { code?: string }).code ?? '').not.toMatch(/^AI_TARGET_/);
    });

    it('control: a repo gone from the config is no new name for a command that creates none', async () => {
      const { runs, run } = recorder();
      const answer = await runAiTool(
        contextOf(run, said(['tidy up the old backups'])),
        spec('backup_repair'),
        { 'repo-ref': 'gone' },
        nextCall()
      );
      expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
      expect(runs).toHaveLength(0);
    });

    it('control: a restore never lands on a repo that exists, named or not', async () => {
      const { runs, run } = recorder();
      const answer = await runAiTool(
        contextOf(run, said(["get me yesterday's shop"])),
        spec('backup_restore'),
        restore('db'),
        nextCall()
      );
      // Refused before the naming question: the command makes a new repo, so the name has to be free.
      expect(answer).toMatchObject({ status: 'refused', code: 'RESTORE_INPUT' });
      expect(runs).toHaveLength(0);
    });
  });

  describe('the question card the executor asks', () => {
    /** A turn whose host keeps every card the guards ask, by tool call id. */
    function asking(userTexts: string[]) {
      const asked = new Map<string, AiQuestion[]>();
      const facts: AiConversationFacts = {
        ...said(userTexts),
        questions: { ask: (toolCallId, questions) => asked.set(toolCallId, questions) },
      };
      return { facts, asked };
    }
    const labelsOf = (questions: AiQuestion[] | undefined) =>
      questions?.flatMap((q) => q.options.map((o) => o.label)) ?? [];

    it('a target the user never named draws a card listing the candidates, and nothing runs', async () => {
      const { runs, run } = recorder();
      const { facts, asked } = asking(['clean up the old stuff please']);
      const answer = await runAiTool(
        contextOf(run, facts),
        spec('repo_delete'),
        { ref: 'shop:b' },
        { toolCallId: 'del-1' }
      );
      expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
      expect(reasonOf(answer)).toMatch(/question card/);
      const card = asked.get('del-1');
      expect(AiQuestionsSchema.safeParse(card).success).toBe(true);
      expect(card?.[0]?.question).toMatch(/shop:b/);
      expect(card?.[0]?.question).toMatch(/db, shop, shop:a, shop:b, shop:other/);
      // The repo the call was on leads, whatever its place in the alphabet, and none is always a choice.
      expect(labelsOf(card)).toEqual(['shop:b', 'db', 'shop', 'None of these']);
      expect(runs).toHaveLength(0);
    });

    it('before a delete an original is never the first button; before a restart it leads', async () => {
      const { run } = recorder();
      const cardFor = async (tool: string, toolCallId: string) => {
        const { facts, asked } = asking(['take care of the old one']);
        await runAiTool(contextOf(run, facts), spec(tool), { ref: 'shop' }, { toolCallId });
        return labelsOf(asked.get(toolCallId));
      };
      // One click on the first button must not lose an original.
      expect(await cardFor('repo_delete', 'del-2')).toEqual([
        'shop:a',
        'shop',
        'db',
        'None of these',
      ]);
      expect(await cardFor('repo_up', 'up-9')).toEqual(['shop', 'db', 'shop:a', 'None of these']);
    });

    it('an ambiguous name asks which of the matching repos is meant', async () => {
      const { run } = recorder();
      const { facts, asked } = asking(['restart the shop fork']);
      expect(
        await runAiTool(
          contextOf(run, facts),
          spec('repo_up'),
          { ref: 'shop:a' },
          { toolCallId: 'up-1' }
        )
      ).toMatchObject({ status: 'refused', code: AI_TARGET_AMBIGUOUS });
      const card = asked.get('up-1');
      expect(AiQuestionsSchema.safeParse(card).success).toBe(true);
      expect(labelsOf(card)).toEqual(['shop:a', 'shop', 'shop:b', 'None of these']);
      expect(card?.[0]?.question).toMatch(/several repositories/);
    });

    it('a name the user gave leads over the repo the call was on', async () => {
      const { run } = recorder();
      const { facts, asked } = asking(['restart db']);
      await runAiTool(
        contextOf(run, facts),
        spec('repo_up'),
        { ref: 'shop:b' },
        { toolCallId: 'up-2' }
      );
      expect(labelsOf(asked.get('up-2'))).toEqual(['db', 'None of these']);
    });

    it('one candidate still makes a valid card, with a way to say none of them', async () => {
      const { run } = recorder();
      const { facts, asked } = asking(['hello']);
      const lone: Families = {
        db: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: guid(5) } },
        },
      };
      await runAiTool(
        contextOf(run, facts, configOf(lone)),
        spec('repo_down'),
        { ref: 'db' },
        { toolCallId: 'down-1' }
      );
      const card = asked.get('down-1');
      expect(AiQuestionsSchema.safeParse(card).success).toBe(true);
      expect(labelsOf(card)).toEqual(['db', 'None of these']);
    });

    it('a machine the user never named draws a card listing the machines', async () => {
      const { run } = recorder();
      const { facts, asked } = asking(['restart the services']);
      await runAiTool(
        contextOf(run, facts),
        spec('machine_restart-services'),
        { name: 'm2' },
        { toolCallId: 'm-1' }
      );
      const card = asked.get('m-1');
      expect(AiQuestionsSchema.safeParse(card).success).toBe(true);
      expect(card?.[0]?.header).toBe('Which machine');
      expect(labelsOf(card)).toEqual(['m2', 'm1', 'None of these']);
    });

    it('control: with no card host, or a candidate no card can carry, the refusal tells the model to ask', async () => {
      const { run } = recorder();
      const plain = await runAiTool(
        contextOf(run, said(['hello'])),
        spec('repo_delete'),
        { ref: 'shop:b' },
        nextCall()
      );
      expect(reasonOf(plain)).toMatch(/Ask the user which repository they mean/);
      expect(plain).not.toHaveProperty('candidates');
      const { facts, asked } = asking(['restart the services']);
      const long = 'm'.repeat(130);
      const config = configOf(WORLD);
      const machines = { [long]: { ip: '10.1.1.3', user: 'root', port: 22 } };
      const wide = { ...config, resources: { ...config.resources, machines } } as RdcConfig;
      const answer = await runAiTool(
        contextOf(run, facts, wide),
        spec('machine_restart-services'),
        { name: long },
        { toolCallId: 'm-2' }
      );
      expect(answer).toMatchObject({ status: 'refused', code: AI_TARGET_NOT_NAMED });
      expect(reasonOf(answer)).toMatch(/Ask the user which machine they mean/);
      expect(asked.size).toBe(0);
    });

    it('control: a named target runs and asks nothing; another stop asks nothing', async () => {
      const { runs, run } = recorder();
      const { facts, asked } = asking(['restart shop:a']);
      expect(
        await runAiTool(
          contextOf(run, facts),
          spec('repo_up'),
          { ref: 'shop:a' },
          { toolCallId: 'up-2' }
        )
      ).toMatchObject({ status: 'ok' });
      vi.spyOn(GUARD_MODULES['recovery-point'], 'check').mockReturnValue({
        verdict: 'refused',
        code: 'RECOVERY_POINT_REQUIRED',
        reason: 'planted',
      });
      await runAiTool(
        contextOf(run, facts),
        spec('repo_down'),
        { ref: 'shop:a' },
        { toolCallId: 'down-2' }
      );
      expect(asked.size).toBe(0);
      expect(runs).toHaveLength(1);
    });
  });
});

describe('a machine named for a backup names the repositories on it (operator ruling 2026-12-24)', () => {
  const back = async (text: string, tool: string, input: Record<string, unknown>) => {
    const { runs, run } = recorder();
    const answer = await runAiTool(contextOf(run, said([text])), spec(tool), input, nextCall());
    return { ran: runs.length === 1, code: 'code' in answer ? answer.code : undefined };
  };

  it('runs the backup of each repository there, in any language the sentence is in', async () => {
    for (const text of ['back up all repos on m1', 'sichere alle Repos auf m1', 'm1 yedeğini al']) {
      for (const repo of ['db', 'shop:a']) {
        const { code } = await back(text, 'backup_run', { machine: 'm1', repo });
        expect([AI_TARGET_NOT_NAMED, AI_TARGET_AMBIGUOUS], `${text}: ${repo}`).not.toContain(code);
      }
    }
  });

  it('control: nothing else on that machine counts as named, and no backup on another', async () => {
    for (const [tool, input] of [
      ['repo_down', { ref: 'db' }],
      ['repo_delete', { ref: 'db' }],
      ['repo_up', { ref: 'db' }],
      ['backup_restore', { 'artifact-ref': 'db@m1', machine: 'm1', as: 'db' }],
    ] as const) {
      const { ran, code } = await back('delete all repos on m1', tool, input);
      expect(ran, tool).toBe(false);
      if (tool !== 'backup_restore') expect(code, tool).toBe(AI_TARGET_NOT_NAMED);
    }
    const elsewhere = await back('back up all repos on m2', 'backup_run', {
      machine: 'm1',
      repo: 'db',
    });
    expect(elsewhere.code).toBe(AI_TARGET_NOT_NAMED);
  });
});

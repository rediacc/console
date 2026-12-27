/**
 * GR18 of agent/plans/PLAN-sma-security-first.md (finding M3): `ask_form` refuses a command whose
 * contract entry carries an MCP exclusion reason unless the command is on the named permit list, and
 * a permit command is accepted and marked for the permit card. The production list is the table's
 * `permit` rows; the cases about a list as such run with one this test injects.
 */

import { CLI_CONTRACT, getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { permitRows } from '../../../config/command-reversibility.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { ASK_FORM_RULE } from '../form-guidance.js';
import {
  AI_FORM_REFUSED,
  type AiFormToolContext,
  ASK_FORM_TOOL,
  askFormPermits,
  buildFormTool,
  checkAskForm,
  FORM_PERMIT_LIST,
} from '../form-tool.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

/** Every command allowed and grand repos permitted: only the form's own rules can refuse. */
const ALLOW_ALL: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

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
  policy: ALLOW_ALL,
} as RdcConfig;

/** The agent opted in to everything a grant can open: the exclusion must hold regardless. */
const CTX: AiFormToolContext = {
  principal: OWNER,
  config: CONFIG,
  agentGrant: { allowGrandRepos: true, allowClusterOps: true },
};

const formOf = (...commands: Record<string, unknown>[]) => ({ title: 'A form', commands });

const EXCLUDED = /carries an MCP exclusion/;

/** Host-access commands: who may log in to a machine. */
const HOST_ACCESS = [
  { pathKey: 'machine access set', values: { machine: 'm1' } },
  { pathKey: 'machine access remove', values: { machine: 'm1' } },
];

/** Infrastructure commands: cloud resources, storage pools, clusters, disks. */
const INFRASTRUCTURE = [
  { pathKey: 'machine infra tls clear', values: { machine: 'm1' } },
  { pathKey: 'datastore create', values: { machine: 'm1' } },
  { pathKey: 'datastore delete', values: { machine: 'm1' } },
  { pathKey: 'cluster create' },
  { pathKey: 'repo resize', values: { ref: 'shop' } },
];

/** Config mutation the old guidance steered the model toward. */
const CONFIG_FIELDS = [{ pathKey: 'config set' }, { pathKey: 'config clear' }];

/** Every proxy-capable contract command that carries an MCP exclusion reason and is not permitted. */
const ALL_EXCLUDED_PROXYABLE = CLI_CONTRACT.commands
  .filter((c) => c.proxyCapable && c.mcpExcludeReason !== undefined)
  .filter((c) => !FORM_PERMIT_LIST.has(c.pathKey))
  .map((c) => c.pathKey);

describe('ask_form refuses an MCP-excluded command (GR18, M3)', () => {
  it('takes its permit list from the signed table: a backup schedule, and the install and the publish of an app, and its domain', () => {
    expect([...FORM_PERMIT_LIST]).toEqual([
      'backup schedule',
      'backup strategy bind',
      'backup strategy set',
      'backup strategy unbind',
      'blueprint install',
      'blueprint publish',
      'machine infra push',
      'machine infra set',
    ]);
    expect([...FORM_PERMIT_LIST]).toEqual(permitRows());
  });

  it.each([
    ...HOST_ACCESS.map((c) => ['host access', c] as const),
    ...INFRASTRUCTURE.map((c) => ['infrastructure', c] as const),
    ...CONFIG_FIELDS.map((c) => ['config mutation', c] as const),
  ])('refuses a %s command (%o) before it shows', async (_kind, command) => {
    const entry = getCommand(command.pathKey as string);
    expect(entry?.mcpExcludeReason).toBeTruthy();
    // The command is one the executor could run: only the exclusion stands between it and a card.
    expect(entry?.proxyCapable).toBe(true);
    const problems = await checkAskForm(CTX, formOf(command));
    expect(problems.join('\n')).toMatch(EXCLUDED);
    expect(problems.join('\n')).toContain(entry?.mcpExcludeReason ?? '<none>');
  });

  it('refuses every proxy-capable excluded command of the contract', async () => {
    expect(ALL_EXCLUDED_PROXYABLE.length).toBeGreaterThan(10);
    const unrefused: string[] = [];
    for (const pathKey of ALL_EXCLUDED_PROXYABLE) {
      const problems = await checkAskForm(CTX, formOf({ pathKey }));
      if (!EXCLUDED.test(problems.join('\n'))) unrefused.push(pathKey);
    }
    expect(unrefused).toEqual([]);
  });

  it('refuses every command that is no tool of the chat, its own exclusion reason or not', async () => {
    // A reason on a parent group (`repo gpu`, `repo privilege`, `config field`) is not in the entry of
    // the command under it, so 21 commands withheld on purpose carried none.
    const tools = new Set(listProxyTools().map((entry) => entry.command));
    const withheld = CLI_CONTRACT.commands.filter(
      (c) => c.proxyCapable && !tools.has(c.pathKey) && c.mcpExcludeReason === undefined
    );
    expect(withheld.map((c) => c.pathKey)).toEqual(
      expect.arrayContaining(['repo gpu grant', 'repo privilege grant', 'config field set'])
    );
    for (const { pathKey } of withheld) {
      const problems = await checkAskForm(CTX, formOf({ pathKey }));
      expect(problems.join(' '), pathKey).toMatch(/is no tool of this chat/);
    }
  });

  it('refuses the whole form when one excluded command hides behind a clean one', async () => {
    const problems = await checkAskForm(
      CTX,
      formOf(
        { pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } },
        { pathKey: 'machine setup' },
        { pathKey: 'machine access set', values: { machine: 'm1' } }
      )
    );
    expect(problems.join('\n')).toMatch(
      /command 3 \(machine access set\) carries an MCP exclusion/
    );
    expect(problems.every((p) => p.startsWith('command 3 '))).toBe(true);
  });

  it('refuses an excluded command a link joins to a name the form creates', async () => {
    const problems = await checkAskForm(CTX, {
      title: 'A form',
      commands: [
        { pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } },
        { pathKey: 'machine access set', values: { machine: 'web1' } },
      ],
      links: [
        [
          { command: 0, field: 'name' },
          { command: 1, field: 'machine' },
        ],
      ],
    });
    expect(problems.join('\n')).toMatch(EXCLUDED);
  });

  it('refuses even when the policy and the grant would allow it', async () => {
    // CTX already allows every command and opts the agent in; an owner with no grant is refused too.
    const plain: AiFormToolContext = { principal: OWNER, config: CONFIG };
    const problems = await checkAskForm(plain, formOf({ pathKey: 'datastore resize' }));
    expect(problems.join('\n')).toMatch(EXCLUDED);
  });

  it('does not admit a command by a permit entry spelled differently from its pathKey', async () => {
    const permit = new Set(['Machine Access Set', ' machine access set', 'machine  access set']);
    const problems = await checkAskForm(
      CTX,
      formOf({ pathKey: 'machine access set', values: { machine: 'm1' } }),
      permit
    );
    expect(problems.join('\n')).toMatch(EXCLUDED);
  });

  it('does not admit a variant spelling of an excluded pathKey', async () => {
    for (const pathKey of ['Machine Access Set', 'machine access set ', 'machine  access set']) {
      const problems = await checkAskForm(CTX, formOf({ pathKey }));
      expect(problems).not.toEqual([]);
    }
  });

  it('answers the model refused inside the step, and the tool built without a list refuses', async () => {
    const tool = buildFormTool(CTX)[ASK_FORM_TOOL];
    const output = await tool.execute?.(
      formOf({ pathKey: 'machine access set', values: { machine: 'm1' } }) as never,
      { toolCallId: 'f1', messages: [] } as never
    );
    expect(output).toMatchObject({ status: 'refused', code: AI_FORM_REFUSED });
    expect((output as { problems: string[] }).problems.join('\n')).toMatch(EXCLUDED);
  });

  it('leaves a command with no exclusion reason as it was', async () => {
    expect(getCommand('machine add')?.mcpExcludeReason).toBeUndefined();
    expect(
      await checkAskForm(CTX, formOf({ pathKey: 'machine add', values: { name: 'web1' } }))
    ).toEqual([]);
  });
});

describe('a permit-list command is accepted and marked for the permit card', () => {
  const PERMIT = new Set(['machine infra set']);

  it('accepts the permit command', async () => {
    expect(
      await checkAskForm(
        CTX,
        formOf({ pathKey: 'machine infra set', values: { machine: 'm1' } }),
        PERMIT
      )
    ).toEqual([]);
  });

  it('marks exactly the permit commands of the form', () => {
    const form = formOf(
      { pathKey: 'machine add', values: { name: 'web1' } },
      { pathKey: 'machine infra set', values: { machine: 'm1' } }
    );
    expect(askFormPermits(form, PERMIT)).toEqual([1]);
    expect(askFormPermits(form, FORM_PERMIT_LIST)).toEqual([1]);
    expect(askFormPermits(form, new Set())).toEqual([]);
  });

  it('the tool answers form_shown with the permit commands named', async () => {
    const tool = buildFormTool(CTX, PERMIT)[ASK_FORM_TOOL];
    const output = await tool.execute?.(
      formOf({ pathKey: 'machine infra set', values: { machine: 'm1' } }) as never,
      { toolCallId: 'f1', messages: [] } as never
    );
    // Nobody named m1 in this conversation, so the card shows it empty (form-permit.test.ts).
    expect(output).toEqual({
      status: 'form_shown',
      permit: [0],
      emptied: [{ command: 0, field: 'machine' }],
    });
  });

  it('still refuses an excluded command the list does not name', async () => {
    const problems = await checkAskForm(
      CTX,
      formOf(
        { pathKey: 'machine infra set', values: { machine: 'm1' } },
        { pathKey: 'machine access set', values: { machine: 'm1' } }
      ),
      PERMIT
    );
    expect(problems.join('\n')).toMatch(
      /command 2 \(machine access set\) carries an MCP exclusion/
    );
    expect(problems.every((p) => p.startsWith('command 2 '))).toBe(true);
  });

  it('a permit entry does not lift the other checks: a secret prefill is still refused', async () => {
    const problems = await checkAskForm(
      CTX,
      formOf({
        pathKey: 'machine infra set',
        values: { machine: 'm1', 'cf-dns-token': 'S3NTINEL' },
      }),
      PERMIT
    );
    expect(problems.join('\n')).toMatch(/prefills the secret field cf-dns-token/);
  });
});

describe('the ask_form guidance drops the steer toward infrastructure and config fields', () => {
  it('names neither infrastructure nor a config field', () => {
    expect(ASK_FORM_RULE).not.toMatch(/infrastructure/i);
    expect(ASK_FORM_RULE).not.toMatch(/config/i);
    expect(ASK_FORM_RULE).toContain('ask_form');
  });
});

describe('a deletion in a form', () => {
  // A form is no way round the stops of a delete (delete-with-copies.ts, restore-input.ts) or the typed name:
  // one submit would have deleted every copy beside a restore.
  it.each([
    ['a copy', { pathKey: 'repo delete', values: { ref: 'shop:trial' } }],
    ['an original', { pathKey: 'repo delete', values: { ref: 'shop' } }],
    ['a server', { pathKey: 'machine deprovision', values: { name: 'm1' } }],
  ])('of %s is refused, and the model hears to call the tool', async (_what, command) => {
    const problems = await checkAskForm(CTX, formOf(command));
    expect(problems.join('\n')).toMatch(/deletes or destroys .* call the tool itself/);
  });

  it('control: a change that deletes nothing stays a form', async () => {
    const command = { pathKey: 'machine setup', values: { name: 'm1' } };
    expect(await checkAskForm(CTX, formOf(command))).toEqual([]);
  });
});

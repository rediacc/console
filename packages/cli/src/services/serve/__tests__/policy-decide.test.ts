/**
 * The executor's enforcement point asks the one decision function (PLAN-rmcp-decide.md D3):
 * authorize() builds `decide`'s context from the verified principal, the contract entry, the
 * resolved target, the effective policy and, for a remote-MCP grant, the grant row's opt-ins.
 *
 * Covered here, below the HTTP route: the grant principal (opt-in AND ceiling, D22/D20), the
 * `needs_confirmation` answer and its retry (`repo delete` is destructive, `repo expand` is not), the cluster-ops refusal that is new on this path
 * (a datastore verb, which the old path-prefix test never classed as a cluster op), the grant row
 * mapping, and the target resolver's `repo promote` and fail-closed cases.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  type Decision,
  type DecisionTarget,
  decide,
  mergePolicies,
  type PolicyDocument,
} from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import table from '../../../../../shared/src/policy/__fixtures__/decision-table.json' with {
  type: 'json',
};
import { callTargetRef } from '../../ai/tools.js';
import { destinationOf } from '../../policy/target.js';
import {
  type AgentGrantOverrides,
  type AuthorizeArgs,
  authorize,
  clusterSubjectOf,
  grantOverrides,
  PolicyDenied,
  resolveExecutorTarget,
} from '../policy.js';
import type { SessionPrincipal } from '../sessions.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const GRAND: DecisionTarget = {
  machine: 'm1',
  repo: { name: 'shop', state: 'grand' },
  isOpsVm: false,
};

function configWith(policy?: PolicyDocument): RdcConfig {
  return {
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
            latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' },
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
    ...(policy ? { policy } : {}),
  } as RdcConfig;
}

const GRAND_OK: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

/** A run without options, unless the case names some. */
type RunOf = Omit<AuthorizeArgs, 'params'> & Partial<Pick<AuthorizeArgs, 'params'>>;

/** The decision authorize() refused with, or 'allow' when it let the command through. */
function outcome(args: RunOf): Decision | 'allow' {
  try {
    authorize({ params: {}, ...args });
    return 'allow';
  } catch (error) {
    if (error instanceof PolicyDenied) return error.decision;
    throw error;
  }
}

const grantOf = (overrides: Partial<AgentGrantOverrides> = {}): AgentGrantOverrides => ({
  allowGrandRepos: false,
  allowClusterOps: false,
  ...overrides,
});

describe('authorize: no policy document (the executor fails closed on a grand repo)', () => {
  const base = { principal: OWNER, commandPath: 'repo up', config: configWith() } as const;
  const FORK: DecisionTarget = { ...GRAND, repo: { name: 'shop:trial', state: 'fork' } };

  it("refuses an owner on a grand repo, unlike decide()'s null-human-owner-grand row", () => {
    const result = outcome({ ...base, target: GRAND });
    expect(result).toMatchObject({ verdict: 'deny', code: 'GRAND_REPO_DENIED' });
    expect((result as Decision).reason).toMatch(
      /no policy: grand-repo changes need your passkey, or an org policy with allowGrandRepos/
    );
  });

  it.each(table.elsewhere)('answers $code itself, where the passkey would help', (row) => {
    const { code, pathKey: commandPath } = row;
    const run = { ...base, commandPath, target: row.target as DecisionTarget };
    expect(outcome({ ...run, passkeyWouldHelp: true })).toMatchObject({ verdict: 'deny', code });
    expect(outcome(run)).toMatchObject({ code: 'GRAND_REPO_DENIED' });
  });

  describe('with a passkey approval that the route has verified for this run', () => {
    const approved = { ...base, target: GRAND, approvedByPasskey: true } as const;
    const as = (orgRole: 'admin' | 'member') => ({ ...approved, principal: { ...OWNER, orgRole } });

    it.each(['repo up', 'repo delete', 'repo admin template apply', 'repo migrate'])(
      'lets an owner run %s on an original, and an admin',
      (commandPath) => {
        expect(outcome({ ...approved, commandPath })).toBe('allow');
        expect(outcome({ ...as('admin'), commandPath })).toBe('allow');
      }
    );

    it('refuses a member, an agent grant, and a repo that the settings do not know', () => {
      expect(outcome(as('member'))).toMatchObject({ verdict: 'deny' });
      const agentGrant = grantOf({ allowGrandRepos: true });
      expect(outcome({ ...approved, agentGrant })).toMatchObject({ verdict: 'deny' });
      const target: DecisionTarget = { ...GRAND, repo: { name: 'nope', state: 'unresolved' } };
      expect(outcome({ ...approved, target })).toMatchObject({ code: 'GRAND_REPO_DENIED' });
    });

    it('refuses an owner where a policy says no, and where it says nothing of originals', () => {
      const says = (allowGrandRepos?: boolean) =>
        configWith({
          version: 1,
          defaults: {
            commands: { allow: ['*'] },
            ...(allowGrandRepos === undefined ? {} : { allowGrandRepos }),
          },
        });
      for (const config of [says(false), says()]) {
        expect(outcome({ ...approved, config })).toMatchObject({ code: 'GRAND_REPO_DENIED' });
      }
    });

    it('names the passkey to whom it helps, and not to a member', () => {
      const reasonOf = (args: RunOf) => (outcome(args) as Decision).reason;
      expect(reasonOf({ ...base, target: GRAND })).toMatch(/need your passkey, or an org policy/);
      expect(reasonOf({ ...base, principal: as('member').principal, target: GRAND })).not.toMatch(
        /passkey/
      );
    });
  });

  it('refuses an unresolved target and a route that names no repo', () => {
    const unresolved: DecisionTarget = { ...GRAND, repo: { name: 'nope', state: 'unresolved' } };
    expect(outcome({ ...base, target: unresolved })).toMatchObject({ code: 'GRAND_REPO_DENIED' });
    expect(outcome({ ...base, machineName: 'm1' })).toMatchObject({ code: 'GRAND_REPO_DENIED' });
  });

  it('refuses an agent grant opted in to every grand repo, destructive or not', () => {
    const agentGrant = grantOf({ allowGrandRepos: true });
    expect(outcome({ ...base, target: GRAND, agentGrant })).toMatchObject({
      code: 'AGENT_OPT_IN_MISSING',
    });
    const destructive = { ...base, commandPath: 'repo delete', target: GRAND, agentGrant };
    expect(outcome({ ...destructive, confirmation: { granted: true } })).toMatchObject({
      code: 'AGENT_OPT_IN_MISSING',
    });
  });

  it('allows an owner on a fork, a read of a grand, and an ops-VM grand (controls)', () => {
    expect(outcome({ ...base, target: FORK })).toBe('allow');
    expect(outcome({ ...base, commandPath: 'repo status', target: GRAND })).toBe('allow');
    expect(outcome({ ...base, target: { ...GRAND, isOpsVm: true } })).toBe('allow');
  });

  it('allows an owner on a grand once a policy sets allowGrandRepos (control)', () => {
    expect(outcome({ ...base, config: configWith(GRAND_OK), target: GRAND })).toBe('allow');
  });
});

describe('authorize: a ref the config does not name', () => {
  const UNKNOWN: DecisionTarget = { ...GRAND, repo: { name: 'nope', state: 'unresolved' } };
  const base = { principal: OWNER, commandPath: 'repo up', target: UNKNOWN } as const;

  it('is refused with no policy as not found, with the code and the next step of before', () => {
    const got = outcome({ ...base, config: configWith() }) as Decision;
    expect(got).toMatchObject({
      verdict: 'deny',
      code: 'GRAND_REPO_DENIED',
      next: { run: 'rdc repo fork nope --tag <tag>' },
    });
    expect(got.reason).toContain('nope, a repository that was not found in this config');
    // Opting grands in would not make this ref resolve, so the sentence does not send the reader there.
    expect(got.reason).not.toContain('allowGrandRepos');
    expect(got.reason).not.toContain('a grand repo (not a fork)');
  });

  it('is refused as a repo to be created when the command creates it', () => {
    const got = outcome({
      ...base,
      commandPath: 'backup restore',
      target: { ...UNKNOWN, repo: { name: 'shop-restored', state: 'unresolved' } },
      config: configWith(),
    }) as Decision;
    expect(got).toMatchObject({ verdict: 'deny', code: 'GRAND_REPO_DENIED' });
    expect(got.reason).toContain('would create shop-restored, a new grand repo (not a fork)');
    expect(got.reason).toContain('allowGrandRepos');
    expect(got.reason).not.toContain('was not found');
    expect(got.next).toBeUndefined();
  });

  it('is refused for an agent under a policy as not found', () => {
    const got = outcome({ ...base, config: configWith(GRAND_OK), agentGrant: grantOf() });
    expect(got).toMatchObject({ verdict: 'deny', code: 'AGENT_OPT_IN_MISSING' });
    expect((got as Decision).reason).toContain('was not found in this config');
  });

  it('still calls a grand a grand (control)', () => {
    const got = outcome({ ...base, target: GRAND, config: configWith() }) as Decision;
    expect(got.reason).toContain('shop, a grand repo (not a fork)');
  });
});

describe('authorize: a remote-MCP grant principal', () => {
  const base = { principal: OWNER, commandPath: 'repo up', target: GRAND } as const;

  it('allows a human on a grand repo the policy admits (control)', () => {
    expect(outcome({ ...base, config: configWith(GRAND_OK) })).toBe('allow');
  });

  it('refuses an agent whose grant names no grand repo', () => {
    const result = outcome({ ...base, config: configWith(GRAND_OK), agentGrant: grantOf() });
    expect(result).toMatchObject({ verdict: 'deny', code: 'AGENT_OPT_IN_MISSING' });
  });

  it('allows an agent whose grant names the repo for a non-destructive grand change', () => {
    const agentGrant = grantOf({ allowGrandRepos: ['shop'] });
    const args = { ...base, commandPath: 'repo expand', config: configWith(GRAND_OK), agentGrant };
    expect(outcome(args)).toBe('allow');
  });

  it('refuses an agent whose grant names another repo', () => {
    const agentGrant = grantOf({ allowGrandRepos: ['mail'] });
    const result = outcome({ ...base, config: configWith(GRAND_OK), agentGrant });
    expect(result).toMatchObject({ code: 'AGENT_OPT_IN_MISSING' });
  });

  it('keeps the policy ceiling above the grant (D20)', () => {
    const config = configWith({ version: 1, defaults: { commands: { allow: ['repo *'] } } });
    const agentGrant = grantOf({ allowGrandRepos: true });
    expect(outcome({ ...base, config, agentGrant })).toMatchObject({ code: 'GRAND_REPO_DENIED' });
  });

  it('asks a granted agent to confirm a destructive grand change, and allows the confirmed retry', () => {
    const args: RunOf = {
      ...base,
      commandPath: 'repo delete',
      config: configWith(GRAND_OK),
      agentGrant: grantOf({ allowGrandRepos: ['shop'] }),
    };
    expect(outcome({ ...args, agentGrant: grantOf({ allowGrandRepos: true }) })).toMatchObject({
      code: 'AGENT_OPT_IN_MISSING',
    });
    expect(outcome(args)).toMatchObject({
      verdict: 'needs_confirmation',
      code: 'CONFIRMATION_REQUIRED',
      next: { confirm: { argument: 'confirm', value: 'shop' } },
    });
    expect(outcome({ ...args, confirmation: { granted: true } })).toBe('allow');
  });
});

describe('authorize: cluster operations on the executor path', () => {
  const datastoreDelete = {
    principal: OWNER,
    commandPath: 'datastore delete',
    target: { subject: 'ds-data', isOpsVm: false },
  } as const;

  it('refuses a datastore lifecycle verb under a policy without allowClusterOps', () => {
    const config = configWith({ version: 1, defaults: { commands: { allow: ['*'] } } });
    expect(outcome({ ...datastoreDelete, config })).toMatchObject({ code: 'CLUSTER_OPS_DENIED' });
  });

  it('allows it for a human once the policy sets allowClusterOps (control)', () => {
    const config = configWith({
      version: 1,
      defaults: { commands: { allow: ['*'] }, allowClusterOps: true },
    });
    expect(outcome({ ...datastoreDelete, config })).toBe('allow');
  });

  it('refuses a granted agent without the cluster switch, allows it with the switch', () => {
    const config = configWith({
      version: 1,
      defaults: { commands: { allow: ['*'] }, allowClusterOps: true },
    });
    expect(outcome({ ...datastoreDelete, config, agentGrant: grantOf() })).toMatchObject({
      code: 'AGENT_OPT_IN_MISSING',
    });
    expect(
      outcome({ ...datastoreDelete, config, agentGrant: grantOf({ allowClusterOps: true }) })
    ).toBe('allow');
  });

  it('reads the subject from the cluster or datastore positional', () => {
    const entry = getCommand('datastore delete');
    const join = getCommand('cluster join');
    if (!entry || !join) throw new Error('contract entries missing');
    expect(clusterSubjectOf(entry, { datastore: 'ds-data' })).toBe('ds-data');
    expect(clusterSubjectOf(join, { machine: 'm1' })).toBeUndefined();
  });
});

describe('authorize: inputs', () => {
  it.each([
    ['no option', {}, 'allow'],
    ['--cold', { cold: true }, 'GRAND_REPO_DENIED'],
    ['--accept-identity-change', { 'accept-identity-change': true }, 'GRAND_REPO_DENIED'],
    ['options that nobody handed over', undefined, 'GRAND_REPO_DENIED'],
  ])('judges a backup of an original with %s', (_what, params, expected) => {
    const run = {
      principal: OWNER,
      commandPath: 'backup snapshot',
      config: configWith(),
      target: GRAND,
      params,
    } as RunOf;
    const result = outcome(run);
    expect(result === 'allow' ? result : result.code).toBe(expected);
  });

  it('treats a grand-guarded command with no resolved target as grand (fail closed)', () => {
    const config = configWith({ version: 1, defaults: { commands: { allow: ['*'] } } });
    const result = outcome({ principal: OWNER, commandPath: 'repo up', config, machineName: 'm1' });
    expect(result).toMatchObject({ code: 'GRAND_REPO_DENIED' });
  });

  it('refuses to authorize a command the contract does not have', () => {
    expect(() =>
      authorize({
        principal: OWNER,
        commandPath: 'repo nosuchverb',
        params: {},
        config: configWith(),
      })
    ).toThrow(/There is no "rdc repo nosuchverb" command/);
  });
});

describe('grantOverrides', () => {
  it('maps the grant row switches onto the decide overrides', () => {
    expect(grantOverrides(grantOf({ allowGrandRepos: true, allowClusterOps: true }))).toEqual({
      grandRepos: '*',
      clusterOps: '*',
      source: 'grant',
    });
    expect(grantOverrides(grantOf({ allowGrandRepos: ['shop'] }))).toEqual({
      grandRepos: ['shop'],
      clusterOps: null,
      source: 'grant',
    });
  });

  it('grants nothing for false switches or an empty list', () => {
    const none = { grandRepos: null, clusterOps: null, source: 'none' };
    expect(grantOverrides(grantOf())).toEqual(none);
    expect(grantOverrides(grantOf({ allowGrandRepos: [] }))).toEqual(none);
  });
});

describe('resolveExecutorTarget', () => {
  const config = configWith();

  it('resolves a fork and a grand from the request config', async () => {
    const up = getCommand('repo up');
    if (!up) throw new Error('contract entry missing');
    await expect(resolveExecutorTarget(up, { ref: 'shop:trial' }, config)).resolves.toMatchObject({
      repo: { name: 'shop:trial', state: 'fork' },
    });
    await expect(resolveExecutorTarget(up, { ref: 'shop' }, config)).resolves.toMatchObject({
      repo: { name: 'shop', state: 'grand' },
    });
  });

  it('returns a ref the config does not name as unresolved', async () => {
    const up = getCommand('repo up');
    if (!up) throw new Error('contract entry missing');
    await expect(resolveExecutorTarget(up, { ref: 'nosuchrepo' }, config)).resolves.toMatchObject({
      repo: { name: 'nosuchrepo', state: 'unresolved' },
    });
  });

  it('names the grand a promoted fork replaces', async () => {
    const promote = getCommand('repo promote');
    if (!promote) throw new Error('contract entry missing');
    await expect(
      resolveExecutorTarget(promote, { ref: 'shop:trial' }, config)
    ).resolves.toMatchObject({ repo: { name: 'shop', state: 'grand' } });
  });
});

describe('a fork that goes to another machine', () => {
  const twoMachines = (policy?: PolicyDocument): RdcConfig => {
    const config = configWith(policy);
    const machine = { ip: '10.1.1.2', user: 'root', port: 22 };
    return {
      ...config,
      resources: { ...config.resources, machines: { ...config.resources?.machines, m2: machine } },
    } as RdcConfig;
  };
  const limitedTo = (...machines: string[]): PolicyDocument => ({
    version: 1,
    defaults: { commands: { allow: ['*'] }, allowGrandRepos: true, machines },
  });

  /** What the routes do with a call: its target from its arguments, then the decision. */
  async function judged(
    commandPath: string,
    call: { params?: Record<string, unknown>; positionals?: Record<string, unknown> },
    {
      policy,
      agentGrant,
      unsaid,
    }: { policy?: PolicyDocument; agentGrant?: AgentGrantOverrides; unsaid?: true } = {}
  ): Promise<Decision | 'allow'> {
    const entry = getCommand(commandPath);
    if (!entry) throw new Error(`no ${commandPath}`);
    const { params = {}, positionals = {} } = call;
    const config = twoMachines(policy);
    // Without what the caller of the assistant may add by itself: each case says here what was told.
    const ref = { ...callTargetRef(entry, { params, positionals }, undefined) };
    ref.destination = undefined;
    const told = unsaid ? {} : destinationOf(commandPath, params);
    const target = await resolveExecutorTarget(entry, { ...ref, ...told }, config);
    return outcome({ principal: OWNER, commandPath, config, target, agentGrant });
  }
  const shop = { ref: 'shop' };
  const fork = (to?: unknown) => ({
    params: { tag: 't', ...(to === undefined ? {} : { to }) },
    positionals: shop,
  });

  it.each([
    ['a person', undefined],
    ['an agent', grantOf({ allowGrandRepos: ['shop'] })],
  ])('refuses %s a destination that the policy does not allow', async (_who, agentGrant) => {
    const got = await judged('repo fork', fork('m2'), { policy: limitedTo('m1'), agentGrant });
    expect(got).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
    expect((got as Decision).reason).toContain('"m2"');
  });

  it('allows a destination inside the policy, and a fork that stays (controls)', async () => {
    const agentGrant = grantOf();
    const policy = limitedTo('m1', 'm2');
    expect(await judged('repo fork', fork('m2'), { policy, agentGrant })).toBe('allow');
    expect(await judged('repo fork', fork('m2'), { policy: GRAND_OK, agentGrant })).toBe('allow');
    expect(await judged('repo fork', fork(), { policy: limitedTo('m1'), agentGrant })).toBe(
      'allow'
    );
  });

  it('judges the destination by the team policy as well', () => {
    const target = { ...GRAND, destination: 'm2' };
    const decision = decide({
      principal: { kind: 'human', userEmail: OWNER.userEmail, orgRole: 'owner' },
      command: { pathKey: 'repo fork' },
      target,
      policy: mergePolicies(GRAND_OK, { version: 1, defaults: { machines: ['m1'] } }),
      overrides: { grandRepos: null, clusterOps: null, source: 'none' },
      confirmation: { granted: false },
    });
    expect(decision).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
  });

  it.each([
    ['not said', undefined, true] as const,
    ['empty', ''] as const,
    ['a list', ['m1']] as const,
  ])(
    'refuses a destination that is %s where the policy limits the machines',
    async (_what, to, unsaid?: true) => {
      const got = await judged('repo fork', fork(to), { policy: limitedTo('m1'), unsaid });
      expect(got).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
      expect((got as Decision).reason).toContain('another machine');
      // No limit, so nothing to hold it to.
      expect(await judged('repo fork', fork(to), { policy: GRAND_OK, unsaid })).toBe('allow');
    }
  );

  it.each([
    ['repo push', { to: 'm2' }],
    ['repo push', { 'to-machine': 'm2' }],
    ['repo push', { toMachine: 'm2' }],
    ['repo push', { to: 'm1', 'to-machine': 'm2' }],
    ['repo migrate', { to: 'm2' }],
  ])('judges the destination of %s %o', async (command, params) => {
    const call = { params, positionals: shop };
    const got = await judged(command, call, { policy: limitedTo('m1') });
    expect(got).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
    expect(await judged(command, call, { policy: limitedTo('m1', 'm2') })).toEqual(
      Object.keys(params).length === 1 ? 'allow' : got
    );
    expect(await judged(command, call, { policy: GRAND_OK })).toBe('allow');
  });

  it('judges an app that is named without a place by its recorded place', async () => {
    const call = { positionals: shop };
    const got = await judged('repo up', call, { policy: limitedTo('m2') });
    expect(got).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
    expect((got as Decision).reason).toContain('the machine that "shop" is on');
    expect(await judged('repo up', call, { policy: limitedTo('m1') })).toBe('allow');
    expect(await judged('repo up', call, { policy: GRAND_OK })).toBe('allow');
  });

  it('refuses an app whose machine nobody knows only where the policy limits the machines', async () => {
    const call = { positionals: { ref: 'nosuchrepo' } };
    const got = await judged('repo up', call, { policy: limitedTo('m1') });
    expect(got).toMatchObject({ verdict: 'deny', code: 'POLICY_DENIED' });
    expect((got as Decision).reason).toContain('which machine');
    expect(await judged('repo up', call, { policy: GRAND_OK })).toBe('allow');
  });

  it.each([
    [
      'the artifact of an original as a fork',
      { from: 'shop@m2' },
      { as: 'shop-copy', lineage: 'fork' },
    ],
    ['the artifact of an original under a tag', { from: 'shop@m2' }, { as: 'shop:copy' }],
    ['the artifact of a fork', { from: 'shop:trial@m2' }, { as: 'shop-m2:trial', lineage: 'fork' }],
  ])('refuses an agent without opt-ins a restore of %s', async (_what, from, params) => {
    const [name] = getCommand('backup restore')?.positionals ?? [];
    const call = { params, positionals: { [name.name]: from.from } };
    const got = await judged('backup restore', call, { policy: GRAND_OK, agentGrant: grantOf() });
    expect(got).toMatchObject({ verdict: 'deny', code: 'AGENT_OPT_IN_MISSING' });
  });

  it.each([
    ['repo up', {}],
    ['repo push', { to: 'm2' }],
    ['repo migrate', { to: 'm2' }],
  ])('gives an agent without opt-ins no "%s" of the original', async (commandPath, params) => {
    const call = { params, positionals: shop };
    const got = await judged(commandPath, call, { policy: GRAND_OK, agentGrant: grantOf() });
    expect(got).toMatchObject({ verdict: 'deny', code: 'AGENT_OPT_IN_MISSING' });
  });
});

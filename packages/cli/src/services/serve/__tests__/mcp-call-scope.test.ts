/**
 * The limits of a connection against every machine and repository a call names, not only its own target. The last case
 * walks all tools, so a new field that names one, or that makes a reading tool write, is judged or fails here.
 */
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { SLICE_OVERRIDES, scopedPointers } from '@rediacc/shared/config-slices';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { describe, expect, it } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { guardMachineRemoval } from '../../machine/machine-remove-guard.js';
import type { AgentGrantScopeAnswer } from '../agent-grant-session.js';
import { globRefusal } from '../mcp-call-scope.js';
import { configOf } from './agent-grant-harness.js';

const base = configOf('cfg', 'near');
const CONFIG = {
  ...base,
  resources: {
    ...base.resources,
    machines: { ...base.resources?.machines, far: { ip: '10.9.9.8', user: 'deploy', port: 22 } },
    repositories: {
      ...base.resources?.repositories,
      other: {
        grand: 'latest',
        placement: { machine: 'far' },
        tags: { latest: { repositoryGuid: '33333333-3333-4333-8333-333333333333' } },
      },
    },
  },
  state: {
    ...base.state,
    datastores: { 'ds-near': { attachedTo: 'near' }, 'ds-far': { attachedTo: 'far' } },
  },
} as unknown as RdcConfig;

const refusal = (
  scope: Partial<AgentGrantScopeAnswer>,
  pathKey: string,
  positionals: Record<string, unknown>,
  params: Record<string, unknown> = {}
) =>
  globRefusal(
    { readOnly: false, ...scope },
    getCommand(pathKey) as ContractCommand,
    { params, positionals, background: false },
    CONFIG
  );

describe('a limit on machines', () => {
  const near = { machines: ['near'] };
  it.each([
    ['repo push', { ref: 'demo' }, { to: 'near' }, { to: 'far' }],
    ['repo push', { ref: 'demo' }, { 'to-machine': 'near' }, { 'to-machine': 'far' }],
    ['repo pull', { ref: 'demo' }, { from: 'near' }, { from: 'far' }],
    ['repo migrate', { ref: 'demo' }, { to: 'near' }, { to: 'far' }],
    ['backup verify', { 'repo-ref': 'demo' }, {}, { 'restore-test': true, 'restore-to': 'far' }],
    [
      'backup restore',
      { 'artifact-ref': 'demo' },
      { machine: 'near', datastore: 'ds-near' },
      { machine: 'near', datastore: 'ds-far' },
    ],
    ['repo list', {}, { machine: 'near' }, { machine: 'near', datastore: 'ds-far' }],
  ])('%s judges the other machine too', async (pathKey, positionals, inside, outside) => {
    expect(await refusal(near, pathKey, positionals, inside)).toBeUndefined();
    expect(await refusal(near, pathKey, positionals, outside)).toMatchObject({
      missing: 'machine',
    });
  });

  it('takes no destination that is left out, unknown, a cluster or a machine yet to be made', async () => {
    for (const params of [{}, { to: 'nearby' }, { to: 'near', provision: 'cloud' }]) {
      expect(await refusal(near, 'repo push', { ref: 'demo' }, params)).toBeDefined();
    }
    const any = { machines: ['*'] };
    expect(await refusal(any, 'repo migrate', { ref: 'demo' }, { to: 'my-cluster' })).toBeDefined();
  });

  it('says the same of what it hides and of what is not there', async () => {
    const reason = async (scope: Partial<AgentGrantScopeAnswer>, ref: string) => {
      const said = await refusal(scope, 'repo status', { ref });
      return [said?.missing, said?.reason.replaceAll(ref, 'X')];
    };
    expect(await reason(near, 'other')).toEqual(await reason(near, 'nowhere'));
    const demo = { repos: ['demo'] };
    expect(await reason(demo, 'other')).toEqual(await reason(demo, 'nowhere'));
    const said = await refusal(near, 'repo status', { ref: 'other' });
    expect(said?.reason).not.toContain('far');
  });

  it('judges an id as the name, and does not tell the name of what it hides', async () => {
    const OTHER = '33333333-3333-4333-8333-333333333333';
    const STRANGER = '99999999-9999-4999-8999-999999999999';
    const only = (name: string) => ({ repos: [name] });
    for (const ref of [OTHER, `${OTHER}@far`]) {
      expect(await refusal(only('other'), 'repo status', { ref })).toBeUndefined();
    }
    expect(
      await refusal({ repos: ['*'] }, 'repo merge', { ref: 'demo' }, { from: OTHER })
    ).toBeUndefined();
    const reasons = async (scope: Partial<AgentGrantScopeAnswer>, id: string) => {
      const own = await refusal(scope, 'repo status', { ref: id });
      const second = await refusal(scope, 'repo merge', { ref: 'demo' }, { from: id });
      return [own, second].map((one) => [one?.missing, one?.reason.replaceAll(id, 'X')]);
    };
    for (const scope of [near, only('demo')]) {
      const hidden = await reasons(scope, OTHER);
      expect(hidden).toEqual(await reasons(scope, STRANGER));
      expect(hidden[0][1]).toContain('does not cover X');
    }
  });

  it('judges the machine a second repository is on, and a machine beside a repository with its own', async () => {
    for (const [pathKey, params] of [
      ['repo merge', { from: 'other' }],
      ['repo diff', { base: 'other' }],
      ['repo diff', { base: 'nowhere' }],
    ] as const) {
      expect(await refusal(near, pathKey, { ref: 'demo' }, params), pathKey).toBeDefined();
    }
    const artifact = { 'artifact-ref': 'other' };
    expect(await refusal(near, 'backup restore', artifact, { machine: 'near' })).toBeDefined();
    const run = { repo: 'demo@near', machine: 'far' };
    expect(await refusal(near, 'backup run', { strategy: 's' }, run)).toBeDefined();
  });
});

describe('a limit on repositories', () => {
  it('judges the source of a merge and the other side of a comparison', async () => {
    const demo = { repos: ['demo', 'demo:*'] };
    expect(
      await refusal(demo, 'repo merge', { ref: 'demo' }, { from: 'demo:latest' })
    ).toBeUndefined();
    // One that is not there would make the command itself list what is.
    expect(await refusal(demo, 'repo merge', { ref: 'demo' }, { from: 'demo:x' })).toBeDefined();
    expect(await refusal(demo, 'repo merge', { ref: 'demo' }, { from: 'other' })).toBeDefined();
    expect(await refusal(demo, 'repo diff', { ref: 'demo' }, { base: 'other' })).toBeDefined();
  });
});

describe('a read-only connection', () => {
  const ro = { readOnly: true };
  it('refuses the fields that make a reading tool write', async () => {
    const verify = (params: Record<string, unknown>) =>
      refusal(ro, 'backup verify', { 'repo-ref': 'demo' }, params);
    expect(await verify({ deep: true, 'restore-test': false })).toBeUndefined();
    expect(await verify({ 'restore-test': true })).toMatchObject({ missing: 'write' });
    expect(await verify({ 'restore-to': 'near' })).toMatchObject({ missing: 'write' });
    expect(
      await refusal(ro, 'machine status', { name: 'near' }, { 'sync-certs': true })
    ).toMatchObject({ missing: 'write' });
    // Control: the same with a connection that may write.
    expect(
      await refusal({}, 'backup verify', { 'repo-ref': 'demo' }, { 'restore-test': true })
    ).toBeUndefined();
  });
});

/** The words of a field name, so that `replace` is no `place`. */
const words = (field: string): string[] => field.split(/[-_]/);
const has = (field: string, wanted: readonly string[]): boolean =>
  words(field).some((word) => wanted.includes(word));
/** Every field of every tool, as `<command> <field>`, with its contract row when it is an option. */
const FIELDS = listProxyTools().flatMap((tool) => {
  const entry = getCommand(tool.command) as ContractCommand;
  return Object.keys((tool.inputSchema.properties ?? {}) as object).map((key) => {
    const field = key.replaceAll('_', '-');
    const option = entry.options.find(({ long }) => long === field);
    return { tool, entry, field, option, id: `${tool.command} ${field}` };
  });
});

describe('every tool', () => {
  const TARGET_WORDS = 'machine machines repo repos datastore cluster place to from'.split(' ');
  /** Fields that sound like a target and are none: a store or directory to look in, a switch, a path. */
  const HARMLESS = new Set([
    'backup browse from',
    'backup restore from',
    'backup restore to',
    'machine deprovision archive-repos',
    'machine remove archive-repos',
    'machine prune orphaned-repos',
    'config prune orphan-repos',
    'config prune gone-machine-repos',
    'machine setup datastore-path',
    'machine setup datastore-size',
  ]);
  it('has no field that sounds like another target and that no limit judges', () => {
    const unjudged = FIELDS.filter(
      ({ entry, field, option, id }) =>
        option !== undefined &&
        has(field, TARGET_WORDS) &&
        field !== entry.machineOption &&
        field !== entry.repoOption &&
        (option.kinds ?? []).length === 0 &&
        id !== 'backup verify restore-to' &&
        !HARMLESS.has(id)
    );
    expect(unjudged.map(({ id }) => id)).toEqual([]);
  });

  it('that reads has no field that writes and is not refused under read-only', () => {
    const WRITE_WORDS = 'restore sync fix apply force delete remove write repair prune up'.split(
      ' '
    );
    const suspicious = FIELDS.filter(
      ({ tool, field }) => tool.annotations.readOnlyHint && has(field, WRITE_WORDS)
    );
    expect(new Set(suspicious.map(({ id }) => id))).toEqual(
      new Set([
        'backup verify restore-test',
        'backup verify restore-to',
        'machine status sync-certs',
        // Prints a binary file; writes nothing.
        'repo cat force-binary',
      ])
    );
  });
});

describe('what a limited connection holds and what it may call', () => {
  const sections = {
    ...(CONFIG.resources as unknown as Record<string, unknown>),
    state: CONFIG.state,
  };

  it('holds exactly the repositories that a call on them is not refused for', async () => {
    for (const machines of [['near'], ['far'], ['*'], ['nowhere']]) {
      const held = scopedPointers(sections, { machines }).filter((p) =>
        p.startsWith('/repositories/')
      );
      const names = Object.keys(CONFIG.resources?.repositories ?? {});
      const admitted: string[] = [];
      for (const ref of names) {
        if (!(await refusal({ machines }, 'repo status', { ref }))) admitted.push(ref);
      }
      expect(held, String(machines)).toEqual(
        admitted.map((n) => `/repositories/${n}`).sort((a, b) => a.localeCompare(b))
      );
    }
  });

  it('holds every repository that keeps a machine of the limit from being removed', async () => {
    const cut = (machines: string[]): RdcConfig => {
      const held = new Set(scopedPointers(sections, { machines }));
      const all = Object.entries(CONFIG.resources?.repositories ?? {});
      return {
        ...CONFIG,
        resources: {
          ...CONFIG.resources,
          repositories: Object.fromEntries(all.filter(([n]) => held.has(`/repositories/${n}`))),
        },
      } as RdcConfig;
    };
    const removal = (config: RdcConfig, machine: string) =>
      runInRequestContext(
        {
          output: createOutputState(),
          stdout: [],
          stderr: [],
          config: createRequestConfigScope(config),
        },
        () =>
          guardMachineRemoval(machine).then(
            () => 'removable',
            (error: Error) => error.message
          )
      );
    for (const machine of ['near', 'far']) {
      const whole = await removal(CONFIG, machine);
      expect(whole, machine).not.toBe('removable');
      expect(await removal(cut([machine]), machine), machine).toBe(whole);
    }
    // Control: a slice without them would let it go.
    expect(await removal(cut(['nowhere']), 'near')).toBe('removable');
  });

  it('is refused every command that judges by what the config does not hold', async () => {
    const judging = Object.entries(SLICE_OVERRIDES)
      .filter(([, rule]) => rule.kind === 'leaves' && rule.required?.length)
      .map(([pathKey]) => pathKey);
    expect(judging).toContain('machine prune');
    for (const pathKey of judging) {
      for (const scope of [{ machines: ['near'] }, { repos: ['demo'] }]) {
        const said = await refusal(scope, pathKey, { machine: 'near' });
        expect(said?.reason, pathKey).toContain('needs the whole config');
      }
      // Control: a connection without a limit is judged elsewhere.
      expect(await refusal({}, pathKey, { machine: 'near' }), pathKey).toBeUndefined();
    }
  });

  it.each([
    ['one machine', { machines: ['near'] }],
    ['one app', { repos: ['demo'] }],
  ])('is told what a person can do, with a limit to %s', async (_limit, scope) => {
    const calls: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ['repo deleted list', {}, {}],
      ['repo deleted list', {}, { machine: 'near' }],
      ['repo undelete', { name: 'demo' }, {}],
    ];
    for (const [pathKey, positionals, params] of calls) {
      const said = await refusal(scope, pathKey, positionals, params);
      expect(said?.reason, pathKey).toBe(
        `rdc ${pathKey} needs the whole config, and this connection covers a part of it. ` +
          'A person can run it in a terminal, or set up a connection with no limit on machines and repos. Nothing was changed.'
      );
      expect(await refusal({}, pathKey, positionals, params), pathKey).toBeUndefined();
    }
  });

  it.each(['repo up', 'repo down'])('is refused %s of all, and not of one app', async (pathKey) => {
    for (const scope of [{ machines: ['near'] }, { repos: ['demo'] }]) {
      const all = await refusal(scope, pathKey, {}, { all: true, machine: 'near' });
      expect(all?.reason).toContain('needs the whole config');
      const one = await refusal(scope, pathKey, { ref: 'demo' });
      expect(one?.reason ?? '').not.toContain('needs the whole config');
    }
  });
});

/**
 * Every way rdc writes a config, as an agent, against every registered value.
 *
 * The values come from the registry, never from a list here. A schema field without an entry fails the last block.
 * `config edit` is refused to an agent whole; its own test drives it (commands/config/__tests__/edit-agent-gate.test.ts).
 * `vault disable` changes no value but drops the link; commands/__tests__/agent-config-commands.test.ts drives it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import {
  buildPointer,
  COVERAGE_CONTROL_POINTER,
  computeSchemaCoverage,
  coverageControlSchema,
  getByPointer,
  listSensitivityTemplates,
  PERSON_ONLY_POINTERS,
  PERSON_ONLY_TEMPLATES,
  type RdcConfig,
  RdcConfigSchema,
  SENSITIVITY_REGISTRY,
} from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ agent: true, served: false }));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: object) => `${key} ${JSON.stringify(vars ?? {})}`,
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../core/request-context.js')>()),
  currentRequestContext: () => (m.served ? {} : undefined),
}));

const {
  assertAgentKeepsLimits,
  assertAgentMayReplace,
  assertPersonRecovers,
  gateFieldEdit,
  withValueAt,
} = await import('../field-gate.js');

const OLD = 'old-value-of-the-test';
const NEW = 'new-value-of-the-test';
const EMPTY = {} as RdcConfig;

/** One config per registered value and per value for a person only, holding that value and nothing else. */
const TEMPLATES = [...new Set([...listSensitivityTemplates(), ...PERSON_ONLY_POINTERS])];
const CASES = TEMPLATES.map((template) => {
  const leaf = template.replaceAll('*', 'x');
  const parts = leaf.split('/').slice(1);
  const above = parts.map((_, depth) => buildPointer(parts.slice(0, depth)));
  const perEntry = PERSON_ONLY_TEMPLATES.get(template);
  const personOnly =
    perEntry !== undefined ||
    PERSON_ONLY_POINTERS.some((p) => leaf === p || leaf.startsWith(`${p}/`));
  const known = (SENSITIVITY_REGISTRY.get(template)?.kind ?? 'public') !== 'public';
  return {
    leaf,
    above,
    personOnly,
    /** An agent has a command of its own for it, which judges what it does. */
    byCommand: leaf.startsWith('/resources/backupStrategies/x/retention/'),
    // `grandGuid` says that a repository is a fork.
    mayAdd: (!personOnly && !leaf.endsWith('/grandGuid')) || perEntry === 'once-set',
    guarded: known || personOnly,
    before: withValueAt(EMPTY, leaf, OLD),
    after: withValueAt(EMPTY, leaf, NEW),
  };
});
const GUARDED = CASES.filter((c) => c.guarded);
// The counters of the document change with every version of it, so a whole replacement does not judge them.
const REPLACED = GUARDED.filter((c) => c.leaf !== '/version' && c.leaf !== '/schemaVersion');

/** Runs `edit` and answers the text of its refusal, or undefined when it went through. */
function refusal(edit: () => unknown): string | undefined {
  try {
    edit();
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

beforeEach(() => {
  Object.assign(m, { agent: true, served: false });
});

describe('config field set, unset and rotate', () => {
  it('has values to check, and values nobody guards (control)', () => {
    expect(GUARDED.length).toBeGreaterThan(50);
    expect(CASES.length).toBeGreaterThan(GUARDED.length);
  });

  it.each(GUARDED)('refuses $leaf at, above and below it', ({ leaf, above, before, after }) => {
    for (const pointer of [...above, leaf]) {
      const edits = [
        () => gateFieldEdit(before, pointer, getByPointer(after, pointer), {}),
        () => gateFieldEdit(before, pointer, undefined, {}),
        () => gateFieldEdit(before, pointer, getByPointer(after, pointer), { rotate: true }),
        () =>
          gateFieldEdit(before, pointer, getByPointer(after, pointer), {
            current: { value: getByPointer(after, pointer) },
          }),
      ];
      for (const edit of edits) {
        const text = refusal(edit);
        expect(text, `through "${pointer}"`).toBeDefined();
        expect(text).not.toContain(OLD);
        expect(text).not.toContain(NEW);
      }
    }
    expect(refusal(() => gateFieldEdit(before, `${leaf}/x`, NEW, {}))).toBeDefined();
  });

  it.each(CASES)(
    'takes $leaf with the old value, unless it is for a person or has a command',
    (c) => {
      for (const pointer of [...c.above, c.leaf]) {
        const current = { value: getByPointer(c.before, pointer) };
        const edit = () =>
          gateFieldEdit(c.before, pointer, getByPointer(c.after, pointer), { current });
        if (c.byCommand) expect(refusal(edit)).toContain('rdc backup strategy set x --retention');
        else if (c.personOnly) expect(refusal(edit)).toContain('fieldByPerson');
        else expect(edit()).toEqual(c.after);
      }
    }
  );

  it('an edit that changes no registered value needs no proof', () => {
    for (const { before } of CASES) {
      expect(gateFieldEdit(before, '', structuredClone(before), {})).toEqual(before);
    }
  });

  it('a served request may not change what is for a person either', () => {
    Object.assign(m, { agent: false, served: true });
    for (const c of CASES.filter((one) => one.personOnly)) {
      const current = { value: OLD };
      expect(refusal(() => gateFieldEdit(c.before, c.leaf, NEW, { current }))).toContain(
        'fieldByPerson'
      );
    }
  });
});

describe('the writers that replace a config whole', () => {
  it('vault restore: no guarded value may differ', () => {
    for (const { before, after, leaf } of REPLACED) {
      expect(
        refusal(() => assertAgentMayReplace(before, after)),
        leaf
      ).toBeDefined();
      expect(
        refusal(() => assertAgentMayReplace(before, EMPTY)),
        leaf
      ).toBeDefined();
    }
  });

  it('neither brings another rule about old backups: a schedule of a person would carry it out', () => {
    const rules = CASES.filter((c) => c.byCommand);
    expect(rules.length).toBeGreaterThan(5);
    const changes = rules.flatMap(({ before, after }) => [
      ...([
        [before, after],
        [EMPTY, after],
        [before, EMPTY],
      ] as const),
    ]);
    for (const [was, is] of changes) {
      for (const adds of [false, true]) {
        const text = refusal(() => assertAgentMayReplace(was, is, { adds }));
        expect(text).toContain('--retention');
      }
    }
    m.agent = false;
    for (const { before, after } of rules) assertAgentMayReplace(before, after);
  });

  it('config import-machine: a value may be added, never replaced or removed', () => {
    for (const { before, after, leaf, mayAdd } of REPLACED) {
      const adds = { adds: true };
      expect(
        refusal(() => assertAgentMayReplace(before, after, adds)),
        leaf
      ).toBeDefined();
      expect(
        refusal(() => assertAgentMayReplace(before, EMPTY, adds)),
        leaf
      ).toBeDefined();
      expect(refusal(() => assertAgentMayReplace(EMPTY, after, adds)) === undefined).toBe(mayAdd);
    }
  });

  it('config init on a config in use: what is for a person stays', () => {
    // The login has a rule of its own, which the next test finds in the command.
    const login = ['/account/accountServer', '/account/e2ePublicKey'];
    const kept = CASES.filter((c) => c.personOnly);
    for (const { before, after, leaf } of kept.filter((c) => !login.includes(c.leaf))) {
      expect(
        refusal(() => assertAgentKeepsLimits(before, after)),
        leaf
      ).toBeDefined();
    }
  });

  it('config recover is refused whole', () => {
    expect(refusal(assertPersonRecovers)).toContain('configRecover');
  });

  it('a person is stopped by none of them', () => {
    m.agent = false;
    assertPersonRecovers();
    for (const { before, after } of CASES) {
      assertAgentMayReplace(before, after);
      assertAgentKeepsLimits(before, after);
    }
  });

  // The functions above guard nothing unless the commands call them.
  it.each([
    [
      'commands/config.ts',
      [
        'assertPersonRecovers();',
        'assertAgentKeepsLimits(cfg, next)',
        'await assertAgentKeepsServer(configName, normalizeServerUrl(options.server));',
      ],
    ],
    [
      'commands/config-remote-unlink.ts',
      [
        'await assertAgentMayUnlink(configName, remote.apiUrl, true, () => adapterOf(remote, configName));',
      ],
    ],
    [
      'commands/config-remote.ts',
      [
        'await assertAgentMayUnlink(configName, remote.apiUrl, false, () => Promise.resolve(adapter));',
      ],
    ],
    [
      'commands/auth.ts',
      [
        'await assertAgentKeepsServer(getEffectiveConfigName(), server);',
        'await assertAgentKeepsServer(getEffectiveConfigName(), serverUrl);',
      ],
    ],
    [
      'commands/config-import-machine.ts',
      ['await assertAgentMayImport(source, from);', '{ adds: true }'],
    ],
    ['services/config/remote-restore.ts', ['assertAgentMayReplace(current.config, content);']],
    ['commands/config/field.ts', ['gateFieldEdit(cfg, pointer, newValue, proof)']],
    ['commands/config-seal.ts', ['assertPersonSeals();']],
    ['commands/config-master-password.ts', ['assertPersonSeals();']],
    ['commands/preview.ts', ['assertPersonSwitchesPreview();']],
    ['commands/config-remote-enable.ts', ['assertAgentKeepsPolicy(local);']],
    ['commands/config/edit.ts', ['if (gate.agent && gate.needsAgentGate) {']],
  ])('%s calls its guard', (file, calls) => {
    const source = readFileSync(join(import.meta.dirname, '..', '..', '..', file), 'utf8');
    for (const call of calls) expect(source).toContain(call);
  });
});

describe('the executor and MCP', () => {
  it('reach a config only through config field set and unset, which the gate judges there too', () => {
    const writers = ['set', 'unset', 'rotate'].map((verb) => `config field ${verb}`);
    writers.push('config edit', 'config recover', 'config import-machine', 'config init');
    writers.push('vault restore', 'vault disable');
    const served = CLI_CONTRACT.commands
      .filter((c) => writers.includes(c.pathKey) && c.proxyCapable)
      .map((c) => c.pathKey)
      .sort((a, b) => a.localeCompare(b));
    expect(served).toEqual(['config field set', 'config field unset']);
  });

  it('no MCP tool is one of the writers', async () => {
    const { buildAllTools } = await import('../../../commands/mcp/tools.js');
    const names = buildAllTools().map((tool) => tool.name);
    expect(names.length).toBeGreaterThan(20);
    expect(
      names.filter((n) => /^(config_(field|edit|recover|import|init)|vault_)/.test(n))
    ).toEqual([]);
  });
});

describe('a new field of the config', () => {
  it('is registered or for a person only', () => {
    const uncovered = (schema: Parameters<typeof computeSchemaCoverage>[0]) =>
      computeSchemaCoverage(schema, listSensitivityTemplates(), PERSON_ONLY_POINTERS).uncovered;
    expect(uncovered(RdcConfigSchema)).toEqual([]);
    expect(uncovered(coverageControlSchema())).toEqual([COVERAGE_CONTROL_POINTER]);
  });
});

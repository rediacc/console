/**
 * The reversibility table (PLAN-sma-guardrails GR7, signed in GR8): the generator's refusals, the
 * union control before a signature, the signed tiers of the 18 disputed commands, the GUID rule
 * for grand or fork, and the permit rows against GR18's form permit list.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createDescriptionResolver,
  loadEnglish,
  walkContractCommands,
} from '../../../scripts/lib/command-tree-lib.js';
import { cli } from '../../cli.js';
import { FORM_PERMIT_LIST } from '../../services/ai/form-tool.js';
import { COMMAND_METADATA } from '../command-metadata.js';
import {
  approvalTier,
  COMMAND_REVERSIBILITY,
  contractReversibility,
  dangerOf,
  effectiveRow,
  flagsDisagree,
  KNOWN_APART,
  permitRows,
  REVERSIBILITY_SIGNED_OFF,
  type ReversibilityInput,
  type ReversibilityRow,
  reversibilityProblems,
  signedOffOf,
} from '../command-reversibility.js';
import { TAP } from '../command-reversibility-builders.js';
import { COMMAND_SEVERITY } from '../command-safety.js';

const ROOT = resolve(__dirname, '../../../../..');
const GENERATOR = resolve(ROOT, 'scripts/gen/reversibility.ts');
const TABLE_FILE = resolve(__dirname, '../command-reversibility.ts');

const liveInputs = (): ReversibilityInput[] =>
  Object.entries(COMMAND_SEVERITY).map(([pathKey, severity]) => {
    const meta = COMMAND_METADATA[pathKey];
    return {
      pathKey,
      severity,
      ...(meta?.mcp ? { destructive: meta.mcp.destructive } : {}),
      ...(meta?.mcpExcludeReason ? { mcpExcludeReason: meta.mcpExcludeReason } : {}),
    };
  });

/** Run the generator with `planted` inputs (or none); returns its exit code and stderr. */
function runGenerator(planted?: ReversibilityInput[]): { rc: number | null; stderr: string } {
  const args = ['tsx', GENERATOR];
  if (planted) {
    const file = join(mkdtempSync(join(tmpdir(), 'gr7-plant-')), 'plant.json');
    writeFileSync(file, JSON.stringify(planted));
    args.push('--plant', file);
  }
  const run = spawnSync('npx', args, { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  return { rc: run.status, stderr: run.stderr };
}

/** The 18 commands of the signature, whose two older flags disagreed then (severity caution, MCP destructive). */
const DISPUTED = [
  'backup reconcile',
  'backup repair',
  'backup restore',
  'backup toc-key sync',
  'config prune',
  'machine converge',
  'machine provision',
  'machine restart-services',
  'repo checkout',
  'repo commit',
  'repo create',
  'repo exec',
  'repo fork',
  'repo merge',
  'repo migrate',
  'repo pull',
  'repo push',
  'repo up',
] as const;

/** Of these, what only makes something new: nothing that exists is changed. */
const MAKES_NEW = new Set(['machine provision', 'repo commit']);

/** The commands that are severity caution and MCP destructive now: a change in place that is no loss, and `repo create`, whose annotation is stricter than its row. */
const CAUTION_IN_PLACE = [
  ...DISPUTED.filter((k) => !MAKES_NEW.has(k)),
  'config reconcile',
  'machine scan-keys',
  'machine setup',
  'repo trim',
];

function rowOf(pathKey: string): ReversibilityRow {
  const found = COMMAND_REVERSIBILITY[pathKey];
  if (!found) throw new Error(`no row for ${pathKey}`);
  return found;
}

const sorted = (keys: string[]): string[] => [...keys].sort((a, b) => a.localeCompare(b));

const onRepo = (row: Pick<ReversibilityRow, 'touches'>): boolean =>
  row.touches === 'target' || row.touches === 'source-only';

/** GR7's drafting rule: reads free, X a tap, destructive on a repo a tap on a grand and a click on a fork, the rest a click. */
function draftedTiers(
  row: Pick<ReversibilityRow, 'class' | 'touches'>,
  severity: string
): ReversibilityRow['permitKind'] {
  if (severity === 'none') return { grand: 'none', fork: 'none' };
  if (row.class === 'X') return { grand: 'tap', fork: 'tap' };
  if (severity === 'destructive' && onRepo(row)) return { grand: 'tap', fork: 'click' };
  return { grand: 'click', fork: 'click' };
}

describe('the generator (scripts/gen/reversibility.ts)', () => {
  it('exits 0 on the live table', () => {
    const { rc, stderr } = runGenerator();
    expect(stderr).toBe('');
    expect(rc).toBe(0);
  }, 120_000);

  it('exits 1 on a planted command with no row', () => {
    const { rc, stderr } = runGenerator([{ pathKey: 'repo planted', severity: 'caution' }]);
    expect(rc).toBe(1);
    expect(stderr).toContain('COMMAND_REVERSIBILITY["repo planted"]: missing');
  }, 120_000);

  it('exits 1 on a destructive command with class R', () => {
    const { rc, stderr } = runGenerator([{ pathKey: 'repo fork', severity: 'destructive' }]);
    expect(rc).toBe(1);
    expect(stderr).toContain('COMMAND_REVERSIBILITY["repo fork"]: class R, but COMMAND_SEVERITY');
  }, 120_000);

  it('exits 1 on an MCP-excluded command with aiAccess tool', () => {
    const { rc, stderr } = runGenerator([
      { pathKey: 'repo fork', severity: 'caution', mcpExcludeReason: 'planted' },
    ]);
    expect(rc).toBe(1);
    expect(stderr).toContain('COMMAND_REVERSIBILITY["repo fork"]: aiAccess tool');
  }, 120_000);
});

describe('reversibilityProblems', () => {
  it('finds none on the live commands, so every command has exactly one row', () => {
    expect(reversibilityProblems(liveInputs())).toEqual([]);
    expect(sorted(Object.keys(COMMAND_REVERSIBILITY))).toEqual(
      sorted(Object.keys(COMMAND_SEVERITY))
    );
  });

  it('refuses a row with no touches', () => {
    const broken = { ...rowOf('repo up'), touches: undefined } as unknown as ReversibilityRow;
    const problems = reversibilityProblems([{ pathKey: 'repo up', severity: 'caution' }], {
      'repo up': broken,
    });
    expect(problems).toEqual([
      'COMMAND_REVERSIBILITY["repo up"]: no `touches` (target, source-only, machine or local)',
    ]);
  });

  it('refuses a row whose command is gone', () => {
    expect(reversibilityProblems([], { 'repo gone': rowOf('repo up') })).toEqual([
      'COMMAND_REVERSIBILITY["repo gone"]: no such command',
    ]);
  });

  it('keeps the canary family and repo replicate refresh hand-off only (R34, GR27)', () => {
    for (const pathKey of [
      'repo canary create',
      'repo canary remove',
      'repo canary status',
      'repo canary weight',
      'repo replicate refresh',
    ]) {
      expect(rowOf(pathKey).aiAccess, pathKey).toBe('handoff');
    }
  });
});

describe('the tables agree about a command', () => {
  /** The problems of one command whose live flags are replaced by `flags`. */
  const problemsOf = (pathKey: string, flags: Partial<ReversibilityInput>): string[] => {
    const live = liveInputs().find((i) => i.pathKey === pathKey);
    if (!live) throw new Error(`no command ${pathKey}`);
    return reversibilityProblems([{ ...live, ...flags }], { [pathKey]: rowOf(pathKey) });
  };

  it.each([
    [
      'machine setup',
      { destructive: false },
      'class U says destructive true, but its MCP annotation says destructive false',
    ],
    ['machine setup', { destructive: undefined }, 'aiAccess tool, but it has no MCP tool'],
    ['config ssh set', { destructive: true }, 'aiAccess handoff, but it has an MCP tool'],
    ['cluster create', { severity: 'caution' }, 'class X, but COMMAND_SEVERITY says caution'],
    [
      'machine scan-keys',
      { severity: 'none' },
      'COMMAND_SEVERITY says none, but the row says class U with click/click',
    ],
    [
      'repo fork',
      { destructive: false },
      'its tables agree now, so its entry in KNOWN_APART (mcp-destructive) goes',
    ],
  ] as const)('control: %s with %j is named with both values', (pathKey, flags, problem) => {
    expect(problemsOf(pathKey, {})).toEqual([]);
    expect(problemsOf(pathKey, flags)).toEqual([`COMMAND_REVERSIBILITY["${pathKey}"]: ${problem}`]);
  });

  it('has two tools that read and still write a file or a record, and no other', () => {
    const writes = Object.entries(COMMAND_METADATA)
      .filter(([k, m]) => m.mcp?.timeout === 'write' && COMMAND_SEVERITY[k] === 'none')
      .map(([k]) => k);
    expect(sorted(writes)).toEqual(['backup check', 'incident export']);
  });

  it('refuses an option level that does not raise the level of its command', () => {
    const live = rowOf('repo trim');
    const low = { ...live, optionLevels: [{ ...live, options: ['docker'], severity: 'caution' }] };
    const input = { pathKey: 'repo trim', severity: 'caution', destructive: true } as const;
    expect(reversibilityProblems([input], { 'repo trim': low as ReversibilityRow })).toEqual([
      'COMMAND_REVERSIBILITY["repo trim"]: --docker says U caution click/click, which does not raise the command\'s own U caution click/click',
    ]);
  });
});

describe('the levels of what a command does', () => {
  it.each([
    ['backup retention set', 'destructive', 'U', 'tap'],
    ['cluster create', 'destructive', 'X', 'tap'],
    ['cluster fork', 'destructive', 'X', 'tap'],
    ['cluster join', 'destructive', 'X', 'tap'],
    ['cluster migrate', 'destructive', 'X', 'tap'],
    ['config clear', 'destructive', 'U', 'tap'],
    ['config ssh set', 'destructive', 'U', 'tap'],
    ['auth logout', 'destructive', 'U', 'click'],
    ['datastore attach', 'destructive', 'X', 'tap'],
    ['datastore create', 'destructive', 'X', 'tap'],
    ['machine provision', 'destructive', 'X', 'tap'],
    ['machine scan-keys', 'caution', 'U', 'click'],
    ['ops ssh', 'caution', 'U', 'click'],
    ['plan redeem', 'caution', 'X', 'click'],
    ['preview leave', 'caution', 'U', 'click'],
    ['server backup', 'destructive', 'X', 'tap'],
    ['term connect', 'caution', 'U', 'click'],
    ['vscode cleanup', 'destructive', 'U', 'click'],
  ] as const)('%s is %s, class %s, and needs a %s', (pathKey, severity, cls, tier) => {
    expect(COMMAND_SEVERITY[pathKey]).toBe(severity);
    expect(rowOf(pathKey).class).toBe(cls);
    expect(approvalTier(rowOf(pathKey), undefined)).toBe(tier);
  });
});

describe('the options that raise a level', () => {
  const danger = (pathKey: string, params: Record<string, unknown>) =>
    dangerOf(rowOf(pathKey), COMMAND_SEVERITY[pathKey] ?? 'none', params);

  it.each([
    ['backup strategy set', 'retention', 'destructive', 'U', 'click'],
    ['backup verify', 'restore-test', 'caution', 'R', 'click'],
    ['config prune', 'orphan-repos', 'destructive', 'X', 'tap'],
    ['config prune', 'purge-archived', 'destructive', 'X', 'tap'],
    ['machine repair', 'with-backup', 'caution', 'U', 'tap'],
    ['machine repair', 'window-override', 'caution', 'U', 'tap'],
    ['machine restart-services', 'include-docker', 'caution', 'U', 'tap'],
    ['machine status', 'sync-certs', 'caution', 'R', 'click'],
    ['ops up', 'discard-disks', 'destructive', 'X', 'tap'],
    ['ops up', 'discard-snapshots', 'destructive', 'X', 'tap'],
    ['repo migrate', 'provision', 'destructive', 'X', 'tap'],
    ['repo push', 'provision', 'destructive', 'X', 'tap'],
    ['repo sync download', 'mirror', 'destructive', 'U', 'tap'],
    ['repo sync upload', 'mirror', 'destructive', 'U', 'tap'],
    ['repo trim', 'docker-volumes', 'destructive', 'U', 'tap'],
    ['vault enable', 'force', 'destructive', 'U', 'click'],
  ] as const)('%s --%s is %s, class %s, and needs a %s', (pathKey, option, severity, cls, tier) => {
    const raised = danger(pathKey, { [option]: 'given' });
    expect(raised).toMatchObject({ severity, class: cls });
    expect(raised.permitKind.grand).toBe(tier);
    const own = {
      severity: COMMAND_SEVERITY[pathKey],
      class: rowOf(pathKey).class,
      permitKind: rowOf(pathKey).permitKind,
    };
    for (const off of [undefined, null, false, '', []]) {
      expect(danger(pathKey, { [option]: off }), String(off)).toEqual(own);
    }
  });

  const commands = walkContractCommands(cli, createDescriptionResolver(loadEnglish()));

  /** Each option level that names an option its command does not have. */
  const unknownOptions = (table: Readonly<Record<string, ReversibilityRow>>): string[] =>
    Object.entries(table).flatMap(([pathKey, row]) => {
      const flags = commands.find((c) => c.pathKey === pathKey)?.options.map((o) => o.flags) ?? [];
      const longs = new Set(flags.map((f) => /--([a-z0-9-]+)/.exec(f)?.[1]));
      return (row.optionLevels ?? [])
        .flatMap((level) => level.options)
        .filter((option) => !longs.has(option))
        .map((option) => `${pathKey} --${option}`);
    });

  it('names only options its command has, and the check names one it does not', () => {
    expect(unknownOptions(COMMAND_REVERSIBILITY)).toEqual([]);
    expect(unknownOptions({ 'repo trim': rowOf('repo push') })).toEqual(['repo trim --provision']);
  });

  it('follows the drafting rule, or asks for the passkey', () => {
    for (const [pathKey, row] of Object.entries(COMMAND_REVERSIBILITY)) {
      for (const level of row.optionLevels ?? []) {
        const { touches } = row;
        expect(
          [draftedTiers({ class: level.class, touches }, level.severity), TAP],
          `${pathKey} --${level.options.join(' --')}`
        ).toContainEqual(level.permitKind);
      }
    }
  });

  it('goes into the contract without its reason', () => {
    const push = liveInputs().find((i) => i.pathKey === 'repo push');
    if (!push) throw new Error('repo push missing');
    const fields = contractReversibility(push);
    expect(fields).not.toHaveProperty('reason');
    expect(fields?.optionLevels).toEqual([
      {
        options: ['provision'],
        class: 'X',
        severity: 'destructive',
        permitKind: { grand: 'tap', fork: 'tap' },
      },
    ]);
  });
});

describe('the union before a signature (control)', () => {
  const inputs = liveInputs();

  it('finds exactly the commands whose flags disagree', () => {
    expect(sorted(inputs.filter(flagsDisagree).map((i) => i.pathKey))).toEqual(
      sorted(CAUTION_IN_PLACE)
    );
  });

  it('gives each of them at least class U and the destructive tiers when unsigned', () => {
    for (const input of inputs.filter(flagsDisagree)) {
      const eff = effectiveRow(rowOf(input.pathKey), input, null);
      expect(eff.class, input.pathKey).not.toBe('R');
      expect(eff.permitKind, input.pathKey).toEqual({ grand: 'tap', fork: 'click' });
    }
  });

  it('applies the signed rows once signed', () => {
    const fork = inputs.find((i) => i.pathKey === 'repo fork');
    if (!fork) throw new Error('repo fork missing');
    expect(effectiveRow(rowOf('repo fork'), fork, 'ASKED:2026-12-18T20:47Z').class).toBe('R');
    expect(contractReversibility(fork)?.permitKind).toEqual({ grand: 'none', fork: 'none' });
  });
});

describe('the signature', () => {
  it('carries the Signed-Off header line GR8 accepts, equal to the exported constant', () => {
    const source = readFileSync(TABLE_FILE, 'utf8');
    expect(source).toMatch(/^ \* Signed-Off: ASKED:[0-9T:-]+Z/m);
    expect(signedOffOf(source)).toBe(REVERSIBILITY_SIGNED_OFF);
    expect(REVERSIBILITY_SIGNED_OFF).toBe('ASKED:2026-12-18T20:47Z');
  });

  it('reads no signature from a header without the line', () => {
    expect(signedOffOf('/**\n * The table.\n */')).toBeNull();
  });
});

describe('approval tiers of the signed table', () => {
  it('runs every repo-touching disputed command on a fork with no prompt', () => {
    for (const pathKey of DISPUTED.filter((k) => onRepo(rowOf(k)))) {
      expect(approvalTier(rowOf(pathKey), 'fork'), pathKey).toBe('none');
    }
  });

  it.each([
    ['repo fork', 'none'],
    ['repo checkout', 'none'],
    ['repo commit', 'none'],
    ['repo up', 'click'],
    ['repo exec', 'click'],
    ['repo migrate', 'click'],
    ['backup repair', 'click'],
    ['backup reconcile', 'click'],
    ['repo create', 'click'],
    ['repo merge', 'tap'],
    ['repo pull', 'tap'],
    ['repo push', 'click'],
    ['backup restore', 'tap'],
    ['machine restart-services', 'click'],
    ['machine converge', 'tap'],
    ['backup toc-key sync', 'tap'],
    ['config prune', 'tap'],
    ['machine provision', 'tap'],
  ] as const)('%s on a grand needs %s', (pathKey, tier) => {
    expect(approvalTier(rowOf(pathKey), 'grand')).toBe(tier);
  });

  it('needs a tap for a repo push that overwrites an existing grand on the other machine', () => {
    expect(approvalTier(rowOf('repo push'), 'grand', new Set(['overwrites-grand']))).toBe('tap');
  });

  it('needs nothing for config prune run as a preview', () => {
    expect(approvalTier(rowOf('config prune'), undefined, new Set(['preview']))).toBe('none');
  });

  it('needs a tap for a machine add that logs in with a password, and a click for one that does not', () => {
    expect(approvalTier(rowOf('machine add'), undefined, new Set(['first-login']))).toBe('tap');
    expect(approvalTier(rowOf('machine add'), undefined)).toBe('click');
  });

  it('counts an unresolvable or absent repo as a grand', () => {
    expect(approvalTier(rowOf('repo merge'), 'unresolved')).toBe('tap');
    expect(approvalTier(rowOf('repo up'), undefined)).toBe('click');
  });

  it('gives a machine-wide command one tier whatever the repo state', () => {
    expect(approvalTier(rowOf('machine provision'), 'fork')).toBe('tap');
    expect(approvalTier(rowOf('machine restart-services'), 'fork')).toBe('click');
  });

  it('follows the drafting rule for every other row, or asks for the passkey everywhere', () => {
    // A row above the drafting rule is held by name in approval-rule.test.ts.
    const everywhere = { grand: 'tap', fork: 'tap' };
    const own = Object.entries(COMMAND_SEVERITY).filter(
      ([pathKey]) =>
        !(DISPUTED as readonly string[]).includes(pathKey) &&
        KNOWN_APART[pathKey]?.rule !== 'irreversible'
    );
    for (const [pathKey, severity] of own) {
      // A `when` is a fact of one run; the rule is about the tiers without it.
      const { grand, fork } = rowOf(pathKey).permitKind;
      const allowed = [draftedTiers(rowOf(pathKey), severity)];
      if (severity !== 'none') allowed.push(everywhere as ReversibilityRow['permitKind']);
      expect(allowed, pathKey).toContainEqual({ grand, fork });
    }
  });

  it('holds the money and machine-removal rows at a tap, as class X', () => {
    for (const pathKey of ['machine provision', 'machine deprovision', 'machine remove']) {
      expect(rowOf(pathKey).class, pathKey).toBe('X');
      expect(approvalTier(rowOf(pathKey), 'fork'), pathKey).toBe('tap');
    }
  });
});

describe('the permit rows', () => {
  it("equal GR18's form permit list", () => {
    expect(permitRows()).toEqual(sorted([...FORM_PERMIT_LIST]));
  });
});

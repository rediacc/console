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
import { FORM_PERMIT_LIST } from '../../services/ai/form-tool.js';
import { COMMAND_METADATA } from '../command-metadata.js';
import {
  approvalTier,
  COMMAND_REVERSIBILITY,
  contractReversibility,
  effectiveRow,
  flagsDisagree,
  permitRows,
  REVERSIBILITY_SIGNED_OFF,
  type ReversibilityInput,
  type ReversibilityRow,
  reversibilityProblems,
  signedOffOf,
} from '../command-reversibility.js';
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

/** The 18 commands whose two older flags disagreed (severity caution, MCP destructive). */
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

function rowOf(pathKey: string): ReversibilityRow {
  const found = COMMAND_REVERSIBILITY[pathKey];
  if (!found) throw new Error(`no row for ${pathKey}`);
  return found;
}

const sorted = (keys: string[]): string[] => [...keys].sort((a, b) => a.localeCompare(b));

const onRepo = (row: ReversibilityRow): boolean =>
  row.touches === 'target' || row.touches === 'source-only';

/** GR7's drafting rule: reads free, X a tap, destructive on a repo a tap on a grand and a click on a fork, the rest a click. */
function draftedTiers(row: ReversibilityRow, severity: string): ReversibilityRow['permitKind'] {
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

describe('the union before a signature (control)', () => {
  const inputs = liveInputs();

  it('finds exactly the 18 commands whose flags disagree', () => {
    expect(sorted(inputs.filter(flagsDisagree).map((i) => i.pathKey))).toEqual(DISPUTED);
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
    ['machine converge', 'click'],
    ['backup toc-key sync', 'click'],
    ['config prune', 'click'],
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

  it('follows the drafting rule for every other row', () => {
    for (const [pathKey, severity] of Object.entries(COMMAND_SEVERITY)) {
      if ((DISPUTED as readonly string[]).includes(pathKey)) continue;
      // A `when` is a fact of one run; the rule is about the tiers without it.
      const { grand, fork } = rowOf(pathKey).permitKind;
      expect({ grand, fork }, pathKey).toEqual(draftedTiers(rowOf(pathKey), severity));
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

/**
 * The animation spec of a command (D2 of agent/plans/PLAN-run-animations.md): the static fields
 * generated from the contract, the hand-written overlay, and their merge.
 *
 * The contract owns `destructive`, so an overlay that sets it is refused rather than merged, and an
 * overlay carries i18n keys only, so an English `title` (or English text in a key field) is refused.
 * The generated file is judged against the generator run on the committed contract, and the control
 * deletes one leaf from a contract copy to prove the generator, and the script's `--check`, see it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AnimationOverlaySchema,
  AnimationStaticsFileSchema,
  deriveAnimationStatics,
  isAnimationLeaf,
  mergeAnimationSpec,
  renderAnimationStatics,
} from '../animation-spec.js';
import type { CliContract } from '../types.js';

const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const CONTRACT_PATH = join(ROOT, 'packages/shared/src/cli-contract/data/contract.json');
const GENERATED_PATH = join(
  ROOT,
  'packages/shared/src/cli-contract/data/animations.generated.json'
);
const GENERATOR = join(ROOT, 'scripts/gen/gen-animation-specs.ts');
const TSX = join(ROOT, 'node_modules/.bin/tsx');

const byText = (a: string, b: string) => a.localeCompare(b);

const contract = JSON.parse(readFileSync(CONTRACT_PATH, 'utf8')) as CliContract;
const committedText = readFileSync(GENERATED_PATH, 'utf8');

function forkOverlay(): Record<string, unknown> {
  return {
    command: 'repo fork',
    family: 'cow-clone',
    status: 'gap',
    steps: [
      {
        id: 'reflink',
        titleKey: 'console.animations.steps.reflink.title',
        emits: ['cow_reflink'],
        internal: [],
      },
    ],
    endStates: {
      succeeded: { summaryKey: 'console.animations.end.forkCreated' },
    },
    source: { files: [] },
  };
}

function forkStatics() {
  const statics = deriveAnimationStatics(contract).commands.find((c) => c.command === 'repo fork');
  if (!statics) throw new Error('the contract has no `repo fork` leaf');
  return statics;
}

describe('overlay schema', () => {
  it('accepts a keys-only overlay (the clean control)', () => {
    expect(AnimationOverlaySchema.safeParse(forkOverlay()).success).toBe(true);
  });

  it('accepts status implemented, which a family track sets once its component draws the command', () => {
    expect(
      AnimationOverlaySchema.safeParse({ ...forkOverlay(), status: 'implemented' }).success
    ).toBe(true);
    expect(AnimationOverlaySchema.safeParse({ ...forkOverlay(), status: 'done' }).success).toBe(
      false
    );
  });

  it('refuses an overlay that sets `destructive`, which the contract owns', () => {
    const result = AnimationOverlaySchema.safeParse({
      ...forkOverlay(),
      destructive: false,
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('destructive');
  });

  it('refuses an English `title` on a step', () => {
    const overlay = forkOverlay();
    (overlay.steps as Record<string, unknown>[])[0].title = 'Reflink the image';
    const result = AnimationOverlaySchema.safeParse(overlay);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('title');
  });

  it('refuses English text in a key field', () => {
    const overlay = forkOverlay();
    (overlay.steps as Record<string, unknown>[])[0].titleKey = 'Reflink the image';
    expect(AnimationOverlaySchema.safeParse(overlay).success).toBe(false);
  });

  it('accepts command templates in `next` and `cleanup`, refuses prose (controls both ways)', () => {
    const withEnd = (succeeded: Record<string, unknown>, failed: Record<string, unknown>) => ({
      ...forkOverlay(),
      endStates: { succeeded, failed },
    });
    const ok = withEnd(
      { next: 'repo up {fork}@{machine}' },
      { cleanup: 'repo delete {fork} -m {machine}' }
    );
    expect(AnimationOverlaySchema.safeParse(ok).success).toBe(true);
    for (const prose of [
      'Start the fork with repo up.',
      'repo up the fork, then check it',
      'run repo up {fork}.',
      'Repo up {fork}',
    ]) {
      expect(AnimationOverlaySchema.safeParse(withEnd({ next: prose }, {})).success).toBe(false);
      expect(AnimationOverlaySchema.safeParse(withEnd({}, { cleanup: prose })).success).toBe(false);
    }
  });

  it('documents the limit of the template shape: up to three bare lowercase words pass, four do not', () => {
    const withNext = (next: string) => ({
      ...forkOverlay(),
      endStates: { succeeded: { next }, failed: {} },
    });
    expect(AnimationOverlaySchema.safeParse(withNext('stop now please')).success).toBe(true);
    expect(AnimationOverlaySchema.safeParse(withNext('stop now please sir')).success).toBe(false);
    expect(AnimationOverlaySchema.safeParse(withNext('Stop now please')).success).toBe(false);
  });

  it('refuses a `source.files` entry that is not `path:line`', () => {
    const overlay = {
      ...forkOverlay(),
      source: { files: ['private/renet/pkg/jobs/steps.go'] },
    };
    expect(AnimationOverlaySchema.safeParse(overlay).success).toBe(false);
  });
});

describe('merge', () => {
  it('takes `destructive` and the bindings from the contract', () => {
    const merged = mergeAnimationSpec(forkStatics(), forkOverlay());
    expect(merged.command).toBe('repo fork');
    expect(merged.destructive).toBe(forkStatics().destructive);
    expect(merged.family).toBe('cow-clone');
    expect(merged.bindings).toEqual(forkStatics().bindings);
  });

  it('rejects an overlay carrying `destructive`', () => {
    expect(() =>
      mergeAnimationSpec(forkStatics(), {
        ...forkOverlay(),
        destructive: true,
      })
    ).toThrow(/destructive/);
  });

  it('rejects an overlay carrying an English `title`', () => {
    const overlay = forkOverlay();
    (overlay.steps as Record<string, unknown>[])[0].title = 'Reflink the image';
    expect(() => mergeAnimationSpec(forkStatics(), overlay)).toThrow(/title/);
  });

  it('rejects an overlay for a different command', () => {
    expect(() =>
      mergeAnimationSpec(forkStatics(), {
        ...forkOverlay(),
        command: 'repo up',
      })
    ).toThrow(/repo up/);
  });
});

const OVERLAY_DIR = join(ROOT, 'packages/shared/src/cli-contract/animations/overlay');

/** Merge every overlay through the same path the generator uses; one `file: message` line per refusal. */
function overlayRefusals(dir: string, files: string[]): string[] {
  const statics = deriveAnimationStatics(contract).commands;
  const refused: string[] = [];
  for (const file of files) {
    try {
      const overlay = JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
        command?: string;
      };
      const leaf = statics.find((c) => c.command === overlay.command);
      if (!leaf) throw new Error(`no contract leaf for command ${String(overlay.command)}`);
      mergeAnimationSpec(leaf, overlay);
    } catch (error) {
      refused.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return refused.sort(byText);
}

describe('committed overlays', () => {
  it('every overlay file merges through mergeAnimationSpec', () => {
    const files = readdirSync(OVERLAY_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort(byText);
    expect(files.length).toBeGreaterThan(0);
    expect(overlayRefusals(OVERLAY_DIR, files)).toEqual([]);
  });

  it('control: a planted invalid overlay is refused, and named', () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-control-'));
    try {
      writeFileSync(join(dir, 'good.json'), JSON.stringify(forkOverlay()));
      writeFileSync(join(dir, 'bad.json'), JSON.stringify({ ...forkOverlay(), destructive: true }));
      const refused = overlayRefusals(dir, ['good.json', 'bad.json']);
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatch(/^bad\.json: .*destructive/s);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('generated statics', () => {
  const committed = AnimationStaticsFileSchema.parse(JSON.parse(committedText));
  const leaves = new Map(contract.commands.filter(isAnimationLeaf).map((c) => [c.pathKey, c]));

  it('is not empty', () => {
    expect(committed.commands.length).toBeGreaterThan(0);
  });

  it('every entry is a proxy-capable contract leaf, with its path, severity and `destructive`', () => {
    for (const entry of committed.commands) {
      const leaf = leaves.get(entry.command);
      expect(leaf, entry.command).toBeDefined();
      expect(entry.path).toEqual(leaf?.path);
      expect(entry.severity).toBe(leaf?.severity);
      expect(entry.destructive).toBe(leaf?.severity === 'destructive');
    }
  });

  it('covers every proxy-capable leaf', () => {
    expect(committed.commands.map((c) => c.command).sort(byText)).toEqual(
      [...leaves.keys()].sort(byText)
    );
  });

  it('names the sensitive arguments the contract declares', () => {
    const declared = contract.commands
      .filter(isAnimationLeaf)
      .flatMap((c) => [
        ...c.options.filter((o) => o.sensitive).map((o) => `${c.pathKey}|${o.long}`),
        ...c.positionals.filter((p) => p.sensitive).map((p) => `${c.pathKey}|${p.name}`),
      ]);
    const named = new Set(
      committed.commands.flatMap((c) => c.sensitive.map((s) => `${c.command}|${s}`))
    );
    for (const pair of declared) expect(named.has(pair), pair).toBe(true);
  });

  it('equals the generator run on the committed contract', () => {
    expect(committedText).toBe(renderAnimationStatics(deriveAnimationStatics(contract)));
  });
});

describe('control: a contract missing one leaf', () => {
  const victim = contract.commands.find(isAnimationLeaf);
  if (!victim) throw new Error('the contract has no proxy-capable leaf');
  const pruned: CliContract = {
    ...contract,
    commands: contract.commands.filter((c) => c.pathKey !== victim.pathKey),
  };

  it('changes the generator output', () => {
    const out = renderAnimationStatics(deriveAnimationStatics(pruned));
    expect(out).not.toBe(committedText);
    expect(out).not.toContain(`"command": "${victim.pathKey}"`);
  });

  it('makes the generator script report the committed file stale', () => {
    const dir = mkdtempSync(join(tmpdir(), 'animation-spec-'));
    try {
      const contractCopy = join(dir, 'contract.json');
      const outCopy = join(dir, 'animations.generated.json');
      writeFileSync(outCopy, committedText);
      const run = (path: string) =>
        execFileSync(TSX, [GENERATOR, '--check', '--contract', path, '--out', outCopy], {
          stdio: 'pipe',
        });
      writeFileSync(contractCopy, JSON.stringify(contract));
      expect(() => run(contractCopy)).not.toThrow();
      writeFileSync(contractCopy, JSON.stringify(pruned));
      let status: number | null = null;
      try {
        run(contractCopy);
      } catch (err) {
        status = (err as { status: number | null }).status;
      }
      expect(status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

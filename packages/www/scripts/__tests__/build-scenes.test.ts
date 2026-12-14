/**
 * The scene-drawn diagrams (scripts/build-scenes.ts, src/scenes/<group>/<id>.ts): every scene passes the kit's
 * validate() and the build's own rules, every scene is some row's or mechanism's picture (or an /ai row's), the numbers a scene declares
 * (`figures`) appear in the words of every row that shows it, and the committed SVGs are what the build writes.
 *
 * The scenes import @rediacc/account-ui, which only tsx resolves here (the website tsconfig paths; vitest has no alias
 * for it), so the test runs the build script in its --report and --check modes instead of importing it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// The kit's legend helper is pure TypeScript (no React, no alias), so the test reads it by path.
import { type LegendDiff, legendDiff } from '../../../../private/account/ui/src/visual-kit/legend';
import { MECHANISM_PICTURES } from '../../src/components/solution-pages/mechanism';
import { diagramSlug, ROW_PICTURES } from '../../src/components/solution-pages/rows';

const WWW = fileURLToPath(new URL('../..', import.meta.url));
const TSX = path.join(WWW, '../../node_modules/.bin/tsx');
const SCRIPT = 'scripts/build-scenes.ts';

interface Reported {
  group: string;
  id: string;
  issues: { rule: string; at: string; message: string }[];
  figures: string[];
  legend: { role: string; line?: string; text: string }[];
}

const report = JSON.parse(
  execFileSync(TSX, [SCRIPT, '--report'], { cwd: WWW, encoding: 'utf8', timeout: 60_000 })
) as Reported[];

const en = JSON.parse(
  readFileSync(path.join(WWW, 'src/i18n/translations/en.json'), 'utf8')
) as Record<string, unknown>;

function at(obj: unknown, dotted: string): unknown {
  return dotted
    .split('.')
    .reduce<unknown>(
      (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
      obj
    );
}

interface Use {
  page: string;
  row: string;
}

/**
 * The /ai page's rows: [aiPage.rows key, diagram slug, visual.diagrams key], as `features` in
 * src/pages/[lang]/ai.astro lists them (a test below keeps the two lists equal).
 */
const AI_PAGE_ROWS = [
  ['secrets', 'secrets-redaction', 'secretsRedaction'],
  ['approvals', 'approvals', 'approvals'],
  ['guards', 'guards', 'guards'],
  ['byoModel', 'byo-model', 'byoModel'],
  ['watchOver', 'watch-over', 'watchOver'],
] as const;

/** Every row that shows diagram `slug`: directly, or through its page's mechanism picture, or on /ai. */
function rowsShowing(slug: string): Use[] {
  const out: Use[] = [];
  for (const [row, s] of AI_PAGE_ROWS) if (s === slug) out.push({ page: 'aiPage', row });
  for (const [page, rows] of Object.entries(ROW_PICTURES)) {
    for (const [row, picture] of Object.entries(rows)) {
      const mechanism = MECHANISM_PICTURES[page];
      const shown =
        picture.kind === 'diagram'
          ? (picture.slug ?? diagramSlug(picture.key))
          : picture.kind === 'mechanism' && mechanism?.kind === 'diagram'
            ? mechanism.slug
            : undefined;
      if (shown === slug) out.push({ page, row });
    }
  }
  return out;
}

/** Is diagram `slug` some page's mechanism picture (shown in the disclosure, not in a row)? */
const isMechanism = (slug: string) =>
  Object.values(MECHANISM_PICTURES).some((m) => m.kind === 'diagram' && m.slug === slug);

/** Every catalog key whose words go with diagram `slug` (row pictures and mechanism pictures). */
function diagramKeys(slug: string): string[] {
  const keys = new Set<string>();
  for (const rows of Object.values(ROW_PICTURES))
    for (const picture of Object.values(rows))
      if (picture.kind === 'diagram' && (picture.slug ?? diagramSlug(picture.key)) === slug)
        keys.add(picture.key);
  for (const m of Object.values(MECHANISM_PICTURES))
    if (m.kind === 'diagram' && m.slug === slug) keys.add(m.diagramKey);
  for (const [, s, key] of AI_PAGE_ROWS) if (s === slug) keys.add(key);
  return [...keys].sort((a, b) => a.localeCompare(b));
}

const words = (s: string) => s.replace(/ /g, ' ');

describe('scene-drawn diagrams', () => {
  it('finds the scene files', () => {
    expect(report.length).toBeGreaterThan(0);
  });

  it("knows the /ai page's rows as ai.astro lists them", () => {
    const page = readFileSync(path.join(WWW, 'src/pages/[lang]/ai.astro'), 'utf8');
    for (const [row, slug, key] of AI_PAGE_ROWS)
      expect(page).toContain(`['${row}', '${slug}', '${key}']`);
    expect(page.match(/^\s+\['\w+', '[\w-]+', '\w+'\],$/gm)?.length).toBe(AI_PAGE_ROWS.length);
  });

  it.each(report.map((r) => [`${r.group}/${r.id}`, r] as const))('%s validates', (_, r) => {
    expect(r.issues).toEqual([]);
  });

  it.each(report.map((r) => [r.id, r] as const))('%s is a row or mechanism picture', (_, r) => {
    expect(rowsShowing(r.id).length > 0 || isMechanism(r.id)).toBe(true);
  });

  const declared = report.filter((r) => r.figures.length > 0);
  it.each(declared.map((r) => [r.id, r] as const))(
    "%s: every declared figure is in each showing row's heading or body",
    (_, r) => {
      const uses = rowsShowing(r.id);
      expect(uses.length, `${r.id} declares figures but no row shows it`).toBeGreaterThan(0);
      for (const { page, row } of uses) {
        const node = at(en, `${page}.rows.${row}`) as
          | { heading?: string; body?: string }
          | undefined;
        const text = words(`${node?.heading ?? ''} ${node?.body ?? ''}`);
        for (const figure of r.figures)
          expect(text, `${page}.rows.${row} does not say "${figure}"`).toContain(words(figure));
      }
    }
  );

  it.each(report.map((r) => [r.id, r] as const))(
    '%s: the catalog legend has one entry per scene legend item',
    (_, r) => {
      const keys = diagramKeys(r.id);
      expect(keys.length, `${r.id} has no catalog key`).toBeGreaterThan(0);
      for (const key of keys) {
        const entries = at(en, `visual.diagrams.${key}.legend`);
        expect(Array.isArray(entries), `visual.diagrams.${key}.legend is missing`).toBe(true);
        const diffs: LegendDiff[] = legendDiff(
          r.legend as Parameters<typeof legendDiff>[0],
          entries as Parameters<typeof legendDiff>[1]
        );
        expect(diffs.filter((d) => d.kind === 'count')).toEqual([]);
      }
    }
  );

  it('the build takes the picture from the kit (staticSvg) and needs no global React', () => {
    const src = readFileSync(path.join(WWW, SCRIPT), 'utf8');
    expect(src).toContain('staticSvg(');
    expect(src).not.toMatch(/globalThis/);
    expect(src).not.toMatch(/\.match\(\/<svg/);
  });

  it('build-scenes --check is clean (the committed SVGs are the build output)', () => {
    const run = spawnSync(TSX, [SCRIPT, '--check'], {
      cwd: WWW,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });
});

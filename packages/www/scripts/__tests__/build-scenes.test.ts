/**
 * The scene-drawn diagrams (scripts/build-scenes.ts, src/scenes/<group>/<id>.ts): every scene passes the kit's
 * validate() and the build's own rules, every scene is some row's or mechanism's picture (or an /ai row's or the home page's), the numbers a scene declares
 * (`figures`) appear in the words of every row that shows it, and the committed SVGs are what the build writes.
 *
 * Each legend item's swatch is a mini version of something the scene draws in that role (its `mark`), a denied
 * flow's stop has its legend item, and the catalog legend carries the same marks, so the HTML swatch is that mark.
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
import {
  LEGEND_TONES,
  type LegendDiff,
  legendDiff,
  ROLE_TONE,
} from '../../../../private/account/ui/src/visual-kit/legend';
import { markOf, type Scene } from '../../../../private/account/ui/src/visual-kit/scene';
import { MECHANISM_PICTURES as BASE_MECHANISM } from '../../src/components/solution-pages/mechanism';
import { diagramSlug, ROW_PICTURES } from '../../src/components/solution-pages/rows';
import { SECTOR_ROW_PICTURES } from '../../src/components/solution-pages/rows-sectors';
import { SECTOR_PAGES, sectorContentPath } from '../../src/config/sector-pages';
import { VIDEO_POSTERS } from '../../src/utils/video-poster';

/** Every page's row pictures: solution and persona pages, and the sector pages (each sector's own file). */
const DEFAULT_LINE = 'solid';
const ALL_ROW_PICTURES = { ...ROW_PICTURES, ...SECTOR_ROW_PICTURES };

/** Every page's mechanism picture: the solution and persona pages', and each sector config's own. */
const MECHANISM_PICTURES: typeof BASE_MECHANISM = {
  ...BASE_MECHANISM,
  ...Object.fromEntries(
    Object.values(SECTOR_PAGES).flatMap((c) =>
      c.mechanism ? [[sectorContentPath(c), c.mechanism]] : []
    )
  ),
};

const WWW = fileURLToPath(new URL('../..', import.meta.url));
const TSX = path.join(WWW, '../../node_modules/.bin/tsx');
const SCRIPT = 'scripts/build-scenes.ts';

interface Reported {
  group: string;
  id: string;
  issues: { rule: string; at: string; message: string }[];
  figures: string[];
  legend: { role: string; line?: string; empty?: string; mark?: string; text: string }[];
  /** What the picture draws: each legend swatch must be one of these (the kit's drawnMarks). */
  marks: { mark: string; role: string; line: string }[];
}

const built = JSON.parse(
  execFileSync(TSX, [SCRIPT, '--report'], { cwd: WWW, encoding: 'utf8', timeout: 60_000 })
) as Reported[];
/** The build's POSTER_GROUP: the script is run, not imported, here (its kit import needs the www paths). */
const POSTER_GROUP = 'posters';
/** The diagrams: every scene but the video posters' strips, which have no row, no legend and no catalog words. */
const report = built.filter((r) => r.group !== POSTER_GROUP);
const strips = built.filter((r) => r.group === POSTER_GROUP);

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

/** The home page's diagram pictures (src/components/HomeDifference.astro `pictures`): [slug, visual.diagrams key]. */
const HOME_DIAGRAMS = [['home-approval', 'homeApproval']] as const;

/** Every row that shows diagram `slug`: directly, or through its page's mechanism picture, or on /ai. */
function rowsShowing(slug: string): Use[] {
  const out: Use[] = [];
  for (const [row, s] of AI_PAGE_ROWS) if (s === slug) out.push({ page: 'aiPage', row });
  for (const [page, rows] of Object.entries(ALL_ROW_PICTURES)) {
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
  for (const rows of Object.values(ALL_ROW_PICTURES))
    for (const picture of Object.values(rows))
      if (picture.kind === 'diagram' && (picture.slug ?? diagramSlug(picture.key)) === slug)
        keys.add(picture.key);
  for (const m of Object.values(MECHANISM_PICTURES))
    if (m.kind === 'diagram' && m.slug === slug) keys.add(m.diagramKey);
  for (const [, s, key] of AI_PAGE_ROWS) if (s === slug) keys.add(key);
  for (const [s, key] of HOME_DIAGRAMS) if (s === slug) keys.add(key);
  return [...keys].sort((a, b) => a.localeCompare(b));
}

const words = (s: string) => s.replace(/ /g, ' ');

describe('scene-drawn diagrams', () => {
  it('finds the scene files', () => {
    expect(report.length).toBeGreaterThan(0);
  });

  it("knows the home page's diagrams as HomeDifference.astro lists them", () => {
    const home = readFileSync(path.join(WWW, 'src/components/HomeDifference.astro'), 'utf8');
    for (const [slug, key] of HOME_DIAGRAMS)
      expect(home).toContain(`{ kind: 'diagram', slug: '${slug}', key: '${key}' }`);
    expect(home.match(/kind: 'diagram'/g)?.length).toBe(HOME_DIAGRAMS.length);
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
    const onHome = HOME_DIAGRAMS.some(([s]) => s === r.id);
    expect(rowsShowing(r.id).length > 0 || isMechanism(r.id) || onHome).toBe(true);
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

  it.each(report.map((r) => [r.id, r] as const))(
    "%s: each legend item's mark is a mark the scene draws in that role",
    (_, r) => {
      for (const it of r.legend) {
        const mark = markOf(it as Parameters<typeof markOf>[0]);
        const line = it.line ?? DEFAULT_LINE;
        const drawn = r.marks.some((d) => d.mark === mark && d.role === it.role && d.line === line);
        expect(drawn, `"${it.text}": ${mark} ${line} in ${it.role} is not drawn`).toBe(true);
      }
      // a red T-stop (a denied flow) is explained when it is used
      if (r.marks.some((d) => d.mark === 'stop'))
        expect(r.legend.some((it) => it.mark === 'stop' && it.role === 'danger')).toBe(true);
    }
  );

  it.each(report.map((r) => [r.id, r] as const))(
    "%s: the catalog legend matches item by item: tone, text, line, empty slot and mark (the HTML swatch is the picture's mark)",
    (_, r) => {
      for (const key of diagramKeys(r.id)) {
        const entries = at(en, `visual.diagrams.${key}.legend`);
        if (!Array.isArray(entries)) continue;
        const diffs: LegendDiff[] = legendDiff(
          r.legend as Parameters<typeof legendDiff>[0],
          entries as Parameters<typeof legendDiff>[1]
        );
        // the count has its own test above; a grey swatch for an amber key (round 6) is a tone diff
        expect(
          diffs.filter((d) => d.kind !== 'count'),
          `visual.diagrams.${key}.legend`
        ).toEqual([]);
      }
    }
  );

  it('the build takes the picture from the kit (staticSvg) and needs no global React', () => {
    const src = readFileSync(path.join(WWW, SCRIPT), 'utf8');
    expect(src).toContain('staticSvg(');
    expect(src).not.toMatch(/globalThis/);
    expect(src).not.toMatch(/\.match\(\/<svg/);
  });

  it('--level 2 adds the kit meaning rules on top of level 1; any other level is refused', () => {
    const level2 = JSON.parse(
      execFileSync(TSX, [SCRIPT, '--report', '--level', '2'], {
        cwd: WWW,
        encoding: 'utf8',
        timeout: 60_000,
      })
    ) as Reported[];
    expect(level2.map((r) => r.id)).toEqual(built.map((r) => r.id));
    const KNOWN = new Set([
      'colour',
      'role',
      'ref',
      'grid',
      'padding',
      'contain',
      'mark-size',
      'stroke',
      'legend',
      'caption',
      'cause',
      'null-outcome',
      'meaning',
      'strip',
      'figure',
    ]);
    for (const r of level2) for (const i of r.issues) expect(KNOWN.has(i.rule), i.rule).toBe(true);
    // the report lists each figure as its text, whatever form the scene declares
    for (const r of level2) for (const f of r.figures) expect(typeof f).toBe('string');
    const bad = spawnSync(TSX, [SCRIPT, '--check', '--level', '3'], {
      cwd: WWW,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('--level takes 1 or 2');
  }, 120_000);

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

describe('DiagramFigure legend', () => {
  const figure = readFileSync(path.join(WWW, 'src/components/visual/DiagramFigure.astro'), 'utf8');
  const css = readFileSync(path.join(WWW, 'src/styles/visual.css'), 'utf8');

  it('always draws a swatch: no item is an orphan line of text', () => {
    const start = figure.indexOf('<li class="vk-legend__item"');
    const item = figure.slice(start, figure.indexOf('</li>', start));
    // every item draws its mark in miniature, in its tone, whatever the tone
    expect(item).toContain("class:list={['vk-swatch', toneClass[tone]]}");
    expect(item).toContain('viewBox="0 0 14 14"');
  });

  it("draws each item's mark from the kit's swatch table (swatchOf), never a filled square for every item", () => {
    expect(figure).toContain('swatchOf(entrySwatchMark(item), item.line, roleOfTone(tone))');
    expect(css).toMatch(/\.vk-swatch__fill \{[^}]*fill: var\(--vk-swatch-ink\)/);
    expect(css).toMatch(/\.vk-swatch__line \{[^}]*stroke: var\(--vk-swatch-ink\)/);
    // the round-6 filled square is gone
    expect(css).not.toMatch(/\.vk-swatch \{[^}]*background:/);
  });

  it("takes each item's tone from its role (ROLE_TONE), unknown tones fall back to muted", () => {
    expect(figure).toContain('ROLE_TONE');
    expect(figure).toMatch(/'muted'/);
  });

  it('paints every tone with its kit role colour, the colour the picture uses', () => {
    for (const [role, tone] of Object.entries(ROLE_TONE)) {
      const rule = css.match(new RegExp(`\\.vk-swatch--${tone} \\{([^}]*)\\}`))?.[1] ?? '';
      expect(rule, tone).toContain(`var(--vk-${role}`);
    }
    expect(LEGEND_TONES.length).toBe(Object.keys(ROLE_TONE).length);
  });

  it('draws an EmptySlot item with the mark its meaning has', () => {
    for (const m of ['nothing', 'no-access', 'not-run']) expect(figure).toContain(`'${m}'`);
    // the item's `empty` names the mark (entrySwatchMark), so the swatch is the slot's own
    expect(figure).toContain('entrySwatchMark(item)');
  });
});

/**
 * The video posters' strips (src/utils/video-poster.ts, SPSolutionVideo.astro): one per page that has a film, in the
 * kit's strip box, told apart at a glance.
 */
describe('video poster strips', () => {
  const scenes = import.meta.glob<{ scene: Scene }>('../../src/scenes/posters/poster-*.ts', {
    eager: true,
  });
  /** What a strip draws: every node as kind and role, and every edge's meaning, each as often as it is drawn. */
  const drawing = (scene: Scene) =>
    [
      ...scene.nodes.map((n) => `${n.kind}:${n.state === 'removed' ? 'removed' : n.role}`),
      ...scene.edges.map((e) => `edge:${e.means}`),
    ]
      .sort((a, b) => a.localeCompare(b))
      .join(' ');

  it('every page with a film has its strip, and every strip its page', () => {
    const pages = Object.keys(VIDEO_POSTERS).map((slug) => `poster-${slug}`);
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(strips.map((r) => r.id).sort(byName)).toEqual(pages.sort(byName));
    expect(strips.length).toBe(29);
  });

  it.each(strips.map((r) => [r.id, r] as const))('%s validates as a strip', (_, r) => {
    expect(r.issues).toEqual([]);
    expect(r.legend).toEqual([]);
    expect(r.figures).toEqual([]);
  });

  it('no two strips draw the same things', () => {
    const seen = new Map<string, string>();
    for (const [file, { scene }] of Object.entries(scenes)) {
      const same = seen.get(drawing(scene));
      expect(same, `${file} draws what ${same} draws`).toBeUndefined();
      seen.set(drawing(scene), file);
    }
    expect(seen.size).toBe(strips.length);
  });

  it('a strip says what its page says: its description is written, and it draws no figure', () => {
    for (const { scene } of Object.values(scenes)) {
      expect(scene.description.length, scene.id).toBeGreaterThan(20);
      expect(scene.labels).toEqual([]);
    }
  });
});

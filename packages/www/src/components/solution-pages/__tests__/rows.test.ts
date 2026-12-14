import { describe, expect, it } from 'vitest';
import type { MechanismPicture } from '../mechanism';
import { diagramSlug, ROW_PICTURES, type RowPicture, resolveRows, rowsOf } from '../rows';

const PAGE = 'pages.solutionPages.environmentCloning';
const OTHER = 'pages.solutionPages.encryption';
const PERSONA = 'pages.personaPages.forCtos';

// A local fixture catalog: two diagrams with words, one without an alt.
const catalog: Record<string, unknown> = {
  'visual.diagrams.encryption': {
    alt: 'A locked volume on a machine.',
    legend: [{ tone: 'warning', text: 'Key kept in your config' }],
  },
  'visual.diagrams.forDevops': { alt: 'One repository with many copies.' },
  'visual.diagrams.noWords': { legend: [] },
};
const lookup = (key: string) => catalog[key];

const mechanisms: Record<string, MechanismPicture> = {
  [PAGE]: { kind: 'diagram', slug: 'encryption', diagramKey: 'encryption' },
  [PERSONA]: {
    kind: 'run',
    family: 'backup-vault',
    fixture: 'backup-restore',
    data: { artifact: 'shop' },
  },
};

const pictures: Record<string, Record<string, RowPicture>> = {
  [PAGE]: {
    first: { kind: 'mechanism' },
    second: { kind: 'diagram', key: 'forDevops' },
    third: {
      kind: 'run',
      family: 'cow-clone',
      fixture: 'repo-fork',
      data: { parent: 'billing-api' },
    },
    unworded: { kind: 'diagram', key: 'noWords' },
  },
  [OTHER]: { stray: { kind: 'diagram', key: 'encryption' }, first: { kind: 'mechanism' } },
  [PERSONA]: { drill: { kind: 'mechanism' } },
};

const rowsNode = {
  first: { heading: 'Copies share the blocks', body: 'Only changes take space.' },
  second: { heading: 'A copy per task' },
  third: { heading: 'A fork at rest', body: '' },
  stray: { heading: 'Has a picture only on another page' },
  unworded: { heading: 'Diagram without alt' },
  empty: { body: 'No heading, so no row.' },
};

describe('resolveRows', () => {
  it('keeps catalog order and skips rows without a heading', () => {
    const rows = resolveRows(PAGE, rowsNode, lookup, pictures, mechanisms);
    expect(rows.map((r) => r.key)).toEqual(['first', 'second', 'third', 'stray', 'unworded']);
    expect(rows[0].body).toBe('Only changes take space.');
    expect(rows[1].body).toBeUndefined();
    expect(rows[2].body).toBeUndefined();
  });

  it("draws the page's own mechanism, diagram and run pictures", () => {
    const [first, second, third] = resolveRows(PAGE, rowsNode, lookup, pictures, mechanisms);
    expect(first.picture).toEqual({
      kind: 'diagram',
      slug: 'encryption',
      diagramKey: 'encryption',
      alt: 'A locked volume on a machine.',
      legend: [{ tone: 'warning', text: 'Key kept in your config' }],
    });
    expect(second.picture).toEqual({
      kind: 'diagram',
      slug: 'for-devops',
      diagramKey: 'forDevops',
      alt: 'One repository with many copies.',
      legend: undefined,
    });
    expect(third.picture).toEqual({
      kind: 'run',
      still: { family: 'cow-clone', fixture: 'repo-fork', data: { parent: 'billing-api' } },
    });
  });

  it("a row without its own picture gets none, never another page's", () => {
    const rows = resolveRows(PAGE, rowsNode, lookup, pictures, mechanisms);
    expect(rows.find((r) => r.key === 'stray')?.picture).toBeUndefined();
    // A page with no picture map at all draws nothing, even for a key another page maps.
    const unmapped = resolveRows(
      'pages.solutionPages.auditTrail',
      rowsNode,
      lookup,
      pictures,
      mechanisms
    );
    expect(unmapped.every((r) => r.picture === undefined)).toBe(true);
    // A mechanism row on a page with no mechanism picture stays empty, not another page's mechanism.
    const other = resolveRows(OTHER, rowsNode, lookup, pictures, mechanisms);
    expect(other.find((r) => r.key === 'first')?.picture).toBeUndefined();
  });

  it('a diagram without alt is not drawn', () => {
    const rows = resolveRows(PAGE, rowsNode, lookup, pictures, mechanisms);
    expect(rows.find((r) => r.key === 'unworded')?.picture).toBeUndefined();
  });

  it("a persona page's run mechanism resolves to a still", () => {
    const [drill] = resolveRows(
      PERSONA,
      { drill: { heading: 'A drill' } },
      lookup,
      pictures,
      mechanisms
    );
    expect(drill.picture).toEqual({
      kind: 'run',
      still: { family: 'backup-vault', fixture: 'backup-restore', data: { artifact: 'shop' } },
    });
  });

  it('ignores prototype keys and non-object nodes', () => {
    expect(resolveRows(PAGE, undefined, lookup, pictures, mechanisms)).toEqual([]);
    expect(resolveRows(PAGE, 'rows', lookup, pictures, mechanisms)).toEqual([]);
    expect(resolveRows(PAGE, [{ heading: 'x' }], lookup, pictures, mechanisms)).toEqual([]);
    const [row] = resolveRows(PAGE, { toString: { heading: 'x' } }, lookup, pictures, mechanisms);
    expect(row.picture).toBeUndefined();
  });
});

describe('diagramSlug', () => {
  it('kebab-cases the diagram key', () => {
    expect(diagramSlug('secretsRedaction')).toBe('secrets-redaction');
    expect(diagramSlug('kubernetesClusterMobility')).toBe('kubernetes-cluster-mobility');
  });
});

describe('ROW_PICTURES', () => {
  it('maps only rows that exist on their page, each resolving to its own picture once per page', () => {
    for (const [path, map] of Object.entries(ROW_PICTURES)) {
      const rows = rowsOf('en', path);
      for (const rowKey of Object.keys(map)) {
        expect(rows.find((r) => r.key === rowKey)?.picture, `${path}.rows.${rowKey}`).toBeDefined();
      }
      const drawn = rows.flatMap((r) => {
        const p = r.picture;
        if (!p) return [];
        return [p.kind === 'run' ? JSON.stringify(p.still) : p.slug];
      });
      expect(new Set(drawn).size, path).toBe(drawn.length);
    }
  });
});

/**
 * The legal pages name which org security settings serve which control (PLAN-org-security-levels D11,
 * box X3). legal-soc2.md and legal-iso27001.md each carry a table with one row per registry entry: the
 * setting, its export key (the `key` column of the compliance export) and the control ids the registry
 * gives it. This test reads that table in every locale and holds it equal to the registry, so the page
 * and the export cannot disagree: a new entry, a dropped one or a changed id fails here.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ISO27001_CONTROLS, SOC2_CONTROLS } from '../security-controls.js';
import { SECURITY_SETTINGS, type SecuritySetting } from '../security-levels.js';

const DOCS = fileURLToPath(new URL('../../../../www/src/content/docs/', import.meta.url));
const LOCALES = readdirSync(DOCS, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort((a, b) => a.localeCompare(b));

const byText = (a: string, b: string) => a.localeCompare(b);
const ALL = SECURITY_SETTINGS as readonly SecuritySetting[];
const CONTROL_ID = /\b(?:CC\d+\.\d+|A\.\d+\.\d+)\b/g;

/** Every table row whose second cell is a backticked registry key: key -> the control ids of the row. */
function settingRows(page: string): Map<string, string[]> {
  const keys = new Set(ALL.map((s) => s.key));
  const rows = new Map<string, string[]>();
  for (const line of page.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    // A row is `| label | `key` | ids |`: the split leaves an empty cell at each end.
    if (cells.length !== 5) continue;
    const key = /^`([a-zA-Z.]+)`$/.exec(cells[2] ?? '')?.[1];
    if (!key || !keys.has(key)) continue;
    expect(rows.has(key), `${key} is listed twice`).toBe(false);
    rows.set(
      key,
      [...(cells[3] ?? '').matchAll(CONTROL_ID)].map((m) => m[0])
    );
  }
  return rows;
}

const PAGES = [
  {
    file: 'legal-soc2.md',
    ids: (s: SecuritySetting) => s.controls.soc2,
    closed: SOC2_CONTROLS as readonly string[],
  },
  {
    file: 'legal-iso27001.md',
    ids: (s: SecuritySetting) => s.controls.iso27001,
    closed: ISO27001_CONTROLS as readonly string[],
  },
];

describe('the legal pages map the org security settings to their controls (X3)', () => {
  it('reads every locale', () => {
    expect(LOCALES).toContain('en');
    expect(LOCALES.length).toBeGreaterThanOrEqual(13);
  });

  for (const { file, ids, closed } of PAGES) {
    for (const locale of LOCALES) {
      it(`${locale}/${file} lists every registry entry with exactly its control ids`, () => {
        const rows = settingRows(readFileSync(`${DOCS}${locale}/${file}`, 'utf-8'));
        const expected = new Map(ALL.map((s) => [s.key, [...ids(s)]]));
        expect([...rows.keys()].sort(byText)).toEqual([...expected.keys()].sort(byText));
        for (const [key, want] of expected) expect(rows.get(key), key).toEqual(want);
      });
    }

    it(`every control id the registry cites on ${file} is in the closed list and on the page`, () => {
      const page = readFileSync(`${DOCS}en/${file}`, 'utf-8');
      const cited = new Set(ALL.flatMap((s) => [...ids(s)]));
      expect(cited.size).toBeGreaterThan(0);
      for (const id of cited) {
        expect(closed, id).toContain(id);
        expect(page, id).toContain(id);
      }
    });
  }

  it('CONTROL: a row with a dropped id no longer equals the registry', () => {
    const s = ALL.find((e) => e.controls.soc2.length > 1);
    if (!s) throw new Error('no entry with two SOC 2 ids');
    const row = `| x | \`${s.key}\` | ${s.controls.soc2.slice(1).join(', ')} |`;
    expect(settingRows(row).get(s.key)).not.toEqual([...s.controls.soc2]);
  });
});

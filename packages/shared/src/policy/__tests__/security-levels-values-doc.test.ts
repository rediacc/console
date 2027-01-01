/**
 * The Security levels table of organization-security.md lists each preset setting's value at every
 * level (PLAN-org-security-levels box I2: "levels with their values generated from the registry").
 * This test reads the table in every locale and holds each row equal to the registry, so a changed
 * floor, a new preset entry or a dropped one fails until the page follows. Values are written as
 * code tokens shared by every locale: a number, `on`, `off` (also no limit), `none`, a list joined
 * with commas, or `≤ <minutes>` for an enabled Dangerously allow cap.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SECURITY_LEVELS, SECURITY_SETTINGS, type SecuritySetting } from '../security-levels.js';

const DOCS = fileURLToPath(new URL('../../../../www/src/content/docs/', import.meta.url));
const LOCALES = readdirSync(DOCS, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort((a, b) => a.localeCompare(b));

const byText = (a: string, b: string) => a.localeCompare(b);
const PRESET = (SECURITY_SETTINGS as readonly SecuritySetting[]).filter(
  (s) => s.apply.mode === 'preset' && s.levels
);

/** The page token of a level value. */
function levelToken(value: unknown): string {
  if (value === null || value === false) return 'off';
  if (value === true) return 'on';
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.join(', ');
  if (typeof value === 'object') {
    const v = value as { enabled: boolean; maxMinutes: number | null };
    return v.enabled ? `≤ ${v.maxMinutes}` : 'off';
  }
  return String(value);
}

/** Every table row `| label | `key` | `std` | `hard` | `strict` |` naming a registry key. */
function levelRows(page: string): Map<string, string[]> {
  const rows = new Map<string, string[]>();
  for (const line of page.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length !== 7) continue;
    const key = /^`([a-zA-Z.]+)`$/.exec(cells[2] ?? '')?.[1];
    if (!key) continue;
    expect(rows.has(key), `${key} is listed twice`).toBe(false);
    rows.set(
      key,
      cells.slice(3, 6).map((c) => /^`(.*)`$/.exec(c)?.[1] ?? `(not a code token: ${c})`)
    );
  }
  return rows;
}

describe('the Security levels table matches the registry (I2)', () => {
  it('reads every locale', () => {
    expect(LOCALES.length).toBeGreaterThanOrEqual(13);
  });

  for (const locale of LOCALES) {
    it(`${locale}/organization-security.md lists every preset setting at each level`, () => {
      const rows = levelRows(readFileSync(`${DOCS}${locale}/organization-security.md`, 'utf-8'));
      expect([...rows.keys()].sort(byText)).toEqual(PRESET.map((s) => s.key).sort(byText));
      for (const s of PRESET) {
        const want = SECURITY_LEVELS.map((l) => levelToken(s.levels?.[l]));
        expect(rows.get(s.key), s.key).toEqual(want);
      }
    });
  }

  it('CONTROL: a row whose Strict value drifted no longer matches', () => {
    const s = PRESET.find((e) => e.key === 'session.idleMinutes');
    if (!s?.levels) throw new Error('session.idleMinutes has no levels');
    const row = `| x | \`${s.key}\` | \`off\` | \`720\` | \`90\` |`;
    expect(levelRows(row).get(s.key)).not.toEqual(
      SECURITY_LEVELS.map((l) => levelToken(s.levels?.[l]))
    );
  });

  it('the tokens are the page forms of each kind of value', () => {
    expect(levelToken(null)).toBe('off');
    expect(levelToken(true)).toBe('on');
    expect(levelToken([])).toBe('none');
    expect(levelToken(['auto', 'skip'])).toBe('auto, skip');
    expect(levelToken({ enabled: true, maxMinutes: 60 })).toBe('≤ 60');
    expect(levelToken({ enabled: false, maxMinutes: null })).toBe('off');
    expect(levelToken(720)).toBe('720');
  });
});

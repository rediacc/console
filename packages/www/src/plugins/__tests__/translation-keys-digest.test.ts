import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { catalogDigest } from '../translation-keys.mjs';

type Roots = { cli: string; site: string };

describe('catalogDigest', () => {
  const made: string[] = [];
  /** A pair of catalog roots in a new directory, the website files written in the given order. */
  const make = (site: Record<string, unknown>): Roots => {
    const dir = mkdtempSync(path.join(tmpdir(), 'catalog-digest-'));
    made.push(dir);
    const roots = { cli: path.join(dir, 'cli.json'), site: path.join(dir, 'site') };
    mkdirSync(roots.site);
    writeFileSync(roots.cli, '{"a":"1"}');
    for (const [lang, cliReference] of Object.entries(site)) {
      const file = path.join(roots.site, `${lang}.json`);
      writeFileSync(file, JSON.stringify({ home: 'x', cliReference }));
    }
    return roots;
  };
  let roots: Roots;
  beforeEach(() => {
    roots = make({ en: { t: '1' }, de: { t: '2' } });
  });
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('is stable for unchanged catalogs and changes with a text of rdc', () => {
    const before = catalogDigest(roots);
    expect(catalogDigest(roots)).toBe(before);
    writeFileSync(roots.cli, '{"a":"3"}');
    expect(catalogDigest(roots)).not.toBe(before);
  });

  it('changes with a frame text of any language, and with no other text of the website', () => {
    const before = catalogDigest(roots);
    const de = path.join(roots.site, 'de.json');
    writeFileSync(de, JSON.stringify({ home: 'y', cliReference: { t: '2' } }));
    expect(catalogDigest(roots)).toBe(before);
    writeFileSync(de, JSON.stringify({ home: 'x', cliReference: { t: '3' } }));
    expect(catalogDigest(roots)).not.toBe(before);
  });

  it('binds each frame text to its language', () => {
    const german = make({ en: {}, de: { t: '1' } });
    const french = make({ en: {}, fr: { t: '1' } });
    expect(catalogDigest(german)).not.toBe(catalogDigest(french));
  });

  it('reads only the catalog of a language', () => {
    const before = catalogDigest(roots);
    writeFileSync(path.join(roots.site, 'notes.txt'), 'ignored');
    writeFileSync(path.join(roots.site, '.translation-hashes.json'), '{"cliReference":{"t":"9"}}');
    expect(catalogDigest(roots)).toBe(before);
    writeFileSync(path.join(roots.site, 'fr.json'), '{"cliReference":{"t":"9"}}');
    expect(catalogDigest(roots)).not.toBe(before);
  });

  it('reads the catalog of a language with a script', () => {
    const before = catalogDigest(roots);
    writeFileSync(path.join(roots.site, 'zh-Hant.json'), '{"cliReference":{"t":"9"}}');
    expect(catalogDigest(roots)).not.toBe(before);
  });

  it('digests the same catalogs identically however they were created', () => {
    // Created in the opposite order, so only the sort makes the digests agree.
    expect(catalogDigest(make({ de: { t: '2' }, en: { t: '1' } }))).toBe(catalogDigest(roots));
  });

  it('digests missing catalogs as empty instead of throwing', () => {
    const missing = { cli: path.join(roots.site, 'no.json'), site: path.join(roots.site, 'no') };
    expect(() => catalogDigest(missing)).not.toThrow();
    expect(catalogDigest(missing)).not.toBe(catalogDigest(roots));
  });

  it('skips a dangling symlink entry instead of throwing', () => {
    const before = catalogDigest(roots);
    symlinkSync(path.join(roots.site, 'nowhere'), path.join(roots.site, 'fr.json'));
    expect(catalogDigest(roots)).toBe(before);
  });
});

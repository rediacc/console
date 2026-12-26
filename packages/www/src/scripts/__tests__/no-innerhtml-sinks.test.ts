import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Trusted Types prep: no script or component under src/ writes an HTML string into the page. A glyph is built
 * as DOM nodes and an element is emptied with replaceChildren(), so the site can move to
 * `require-trusted-types-for 'script'` without a policy for its own code.
 */
const SRC = join(__dirname, '..', '..');
const SINK =
  /(?:\.|\[\s*['"`])(?:innerHTML|outerHTML)(?:['"`]\s*\])?\s*(?:\+?=)(?!=)|(?:\.|\[\s*['"`])insertAdjacentHTML(?:['"`]\s*\])?\s*\(/;

const COMMENT = /^\s*(?:\/\/|\*|\/\*)/;

function sinkLines(file: string): string[] {
  const hits: string[] = [];
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (SINK.test(line) && !COMMENT.test(line)) hits.push(`${file}:${i + 1}`);
    });
  return hits;
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.(?:[cm]?[jt]s|[jt]sx|astro)$/.test(entry.name) ? [path] : [];
  });
}

describe('HTML sinks in the www sources', () => {
  it('control: the pattern catches the sink spellings', () => {
    expect(SINK.test("el.innerHTML = '';")).toBe(true);
    expect(SINK.test('el.innerHTML += x')).toBe(true);
    expect(SINK.test('el.outerHTML = x')).toBe(true);
    expect(SINK.test("el.insertAdjacentHTML('beforeend', x)")).toBe(true);
    expect(SINK.test("el['innerHTML'] = x")).toBe(true);
    expect(SINK.test('el["outerHTML"] += x')).toBe(true);
    expect(SINK.test("el['insertAdjacentHTML']('beforeend', x)")).toBe(true);
    expect(SINK.test('el.replaceChildren()')).toBe(false);
    expect(SINK.test('if (a.innerHTML === b) {}')).toBe(false);
  });

  it('no source assigns innerHTML, outerHTML or calls insertAdjacentHTML', () => {
    const offenders = sources(SRC).flatMap(sinkLines);
    expect(offenders).toEqual([]);
  });
});

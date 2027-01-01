/**
 * The engine and rdc know the same files of passwords and keys: `IsSecretPath` of renet withholds them in a diff and behind a link, `isSettingsFile` of rdc keeps an assistant from asking for one. Both lists are read from their sources, so that a name added on one side is missed on the other.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const engine = readFileSync(
  join(here, '../../../../../../private/renet/pkg/repodiff/secret_path.go'),
  'utf8'
);
const rdc = readFileSync(join(here, '../settings-files.ts'), 'utf8');

/** The quoted words between two marks of a source, sorted and each once. */
function wordsIn(source: string, from: string, to: string): string[] {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error(`the list after "${from}" was not found`);
  const quoted = source.slice(start + from.length, end).matchAll(/(["'])(.+?)\1/g);
  // Go escapes the dash inside a class, which JavaScript does not need at its end.
  const words = [...quoted].map((match) => match[2].replaceAll('\\\\-', '-'));
  if (words.length === 0) throw new Error(`the list after "${from}" is empty`);
  return [...new Set(words)].sort((a, b) => a.localeCompare(b));
}

it('the names of the files are the same', () => {
  expect(wordsIn(engine, 'secretBaseNames = []string{', '\n}')).toEqual(
    wordsIn(rdc, 'const FILES = [', '].map(')
  );
});

it('the folders are the same', () => {
  expect(wordsIn(engine, 'secretDirNames = map[string]bool{', '\n}')).toEqual(
    wordsIn(rdc, 'const FOLDERS = new Set([', '])')
  );
});

it('the endings of a copy are the same', () => {
  const inEngine = /secretCopy = regexp\.MustCompile\(`(.+)`\)/.exec(engine)?.[1];
  const inRdc = /const COPY = \/(.+)\/;/.exec(rdc)?.[1];
  const plain = (text?: string) => text?.replaceAll('(?:', '(').replaceAll('\\d', '[0-9]');
  expect(plain(inEngine)).toBeTruthy();
  expect(plain(inEngine)).toBe(plain(inRdc));
});

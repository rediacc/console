/** Every sentence in the catalog is said by some code, and every one reads as a sentence with its names filled in. */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import english from '../../../i18n/locales/en/cli.json' with { type: 'json' };
import { say } from '../install-texts.js';

const HERE = path.resolve(import.meta.dirname, '..');
const code = [
  ...readdirSync(HERE)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => path.join(HERE, name)),
  path.resolve(HERE, '../../commands/blueprint.ts'),
]
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n');
// The texts of the examples are named by the help.
const elsewhere = ['src/config/command-docs.ts']
  .map((file) => readFileSync(path.resolve(HERE, '../../..', file), 'utf8'))
  .join('\n');

interface Tree {
  [key: string]: string | Tree;
}
const keysOf = (tree: Tree, at = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${at}${key}`] : keysOf(value, `${at}${key}.`)
  );

/** Said by its whole key, or by its part of a family such as `failed.${step}`. */
function isSaid(key: string): boolean {
  if (code.includes(`'${key}'`) || code.includes(`'commands.blueprint.${key}'`)) return true;
  if (elsewhere.includes(`'commands.blueprint.${key}'`)) return true;
  const cut = key.lastIndexOf('.');
  return code.includes(`\`${key.slice(0, cut)}.\${`) && isNamed(key.slice(cut + 1));
}
/** The last part of a key, as a quoted word; the two needs of a domain come from the manifest. */
const isNamed = (word: string): boolean =>
  code.includes(`'${word}'`) || ['useful', 'required'].includes(word);

describe('the sentences of the blueprint commands', () => {
  const keys = keysOf(english.commands.blueprint);

  it('are all said somewhere', () => {
    expect(keys.length).toBeGreaterThan(80);
    expect(keys.filter((key) => !isSaid(key))).toEqual([]);
  });

  it('CONTROL: one that no code says is found', () => {
    expect(isSaid('refused.NOBODY_SAYS_THIS')).toBe(false);
    expect(isSaid('nowhere')).toBe(false);
  });

  it('take their names', () => {
    expect(say('refused.ANSWER_MISSING', { id: 'title', label: "What's the title?" })).toBe(
      "An answer is missing: What's the title? (title)"
    );
  });
});

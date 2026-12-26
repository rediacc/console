import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMAND_EXAMPLES } from '../../config/command-docs.js';

/**
 * A value on the command line is in the process list, in the history of the shell and in the transcript of an agent. So no text of
 * rdc proposes one for a secret: `-` reads it from stdin, and `--current ""` says that there is none yet.
 */
const ROOT = join(import.meta.dirname, '../../../../..');
const OPTION = /--(?:value|current|new|test-value)[ =](\S+)/g;
const isOffArgv = (value: string): boolean =>
  /^(?:-|""|\\"\\")$/.test(value.replace(/[`.,;)']+$/, ''));

/** The values in every whole command, which has a repository behind it; the bare name of a command in a sentence is none. */
const proposed = (text: string): string[] =>
  [...text.matchAll(/repo secret (?:set|unset) [^\n]*/g)]
    .flatMap(([command]) => [...command.matchAll(OPTION)].map((match) => match[1]))
    .filter((value) => !isOffArgv(value));

describe('no text proposes the value of a secret as an argument', () => {
  it('the examples of the commands', () => {
    const lines = Object.values(COMMAND_EXAMPLES).flatMap((all) => all.map((one) => one.command));
    expect(lines.filter((line) => line.includes('repo secret set')).length).toBeGreaterThan(0);
    expect(proposed(lines.join('\n'))).toEqual([]);
  });

  it('the texts of rdc, and the skill as far as it is written by hand', () => {
    const skill = join(ROOT, '.claude/skills/rdc');
    // The reference shows the form of each option, `--value <value>`, and what `-` does.
    const pages = readdirSync(skill).filter((name) => name !== 'reference.md');
    const texts = [
      join(ROOT, 'packages/cli/src/i18n/locales/en/cli.json'),
      ...pages.map((name) => join(skill, name)),
    ];
    expect(texts.flatMap((path) => proposed(readFileSync(path, 'utf8')))).toEqual([]);
  });

  it('control: a value, a place for one and a variable are found', () => {
    for (const value of ['s3cr3t', '<new-value>', '"$OLD"', '"<current']) {
      expect(proposed(`rdc repo secret set shop --key K --value ${value} --current ""`)).toEqual([
        value,
      ]);
    }
    expect(proposed('rdc repo secret set shop --key K --value - --current ""')).toEqual([]);
  });
});

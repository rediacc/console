import { describe, expect, it } from 'vitest';
import { cliLineOf } from '../../ai/suggestion.js';
import { asSeen, callWords, dashProblem, flagWords, inDeclaredOrder } from '../call-words.js';
import { CLI_CONTRACT, getCommand } from '../index.js';

const commandOf = (pathKey: string) => {
  const entry = getCommand(pathKey);
  if (!entry) throw new Error(`no command ${pathKey}`);
  return entry;
};

describe('the words of a call', () => {
  it('has the positionals first and each option beside its value', () => {
    expect(callWords(['shop:a'], flagWords('machine', ['one']))).toEqual([
      'shop:a',
      '--machine',
      'one',
    ]);
  });

  it('has a value that begins with a dash in one word with its option', () => {
    expect(flagWords('label', ['--yes'])).toEqual(['--label=--yes']);
    expect(flagWords('label', ['one', '-x'])).toEqual(['--label=one', '--label=-x']);
  });

  it('has positionals that begin with a dash last, behind the two dashes', () => {
    expect(callWords(['shop', '--yes'], ['--user=-x'])).toEqual([
      '--user=-x',
      '--',
      'shop',
      '--yes',
    ]);
  });

  it('has the positionals in the order of the command, whatever order they came in', () => {
    const given = { cmd: 'ls', ref: 'shop:a' };
    expect(Object.entries(inDeclaredOrder(commandOf('repo exec'), given))).toEqual([
      ['ref', 'shop:a'],
      ['cmd', 'ls'],
    ]);
    expect(inDeclaredOrder(undefined, given)).toEqual(given);
  });
});

describe('a name that begins with a dash', () => {
  it.each([
    ['repo up', { ref: '--yes' }, {}, '<ref> of "rdc repo up" cannot begin with a dash.'],
    [
      'repo up',
      { ref: 'shop' },
      { machine: '-x' },
      '--machine of "rdc repo up" cannot begin with a dash.',
    ],
    [
      'repo exec',
      { ref: '-x', cmd: 'ls' },
      {},
      '<ref> of "rdc repo exec" cannot begin with a dash.',
    ],
  ])('is refused by %s', (pathKey, positionals, params, said) => {
    expect(dashProblem(commandOf(pathKey), positionals, params)).toBe(said);
  });

  it.each([
    ['repo exec', { ref: 'shop', cmd: '-l' }, {}],
    ['repo exec', { ref: 'shop', cmd: ['--version'] }, { user: '-x' }],
    ['config set', { key: 'ssh', value: '-1' }, {}],
    ['repo up', { ref: 'shop-a' }, { machine: 'one-two' }],
    ['repo up', {}, {}],
  ])('is not what %s has here: %j', (pathKey, positionals, params) => {
    expect(dashProblem(commandOf(pathKey), positionals, params)).toBeUndefined();
  });

  it('is refused for every argument of every command, but for the two that take any text', () => {
    const open = CLI_CONTRACT.commands.flatMap((entry) =>
      entry.positionals
        .filter(({ name }) => dashProblem(entry, { [name]: '-x' }, {}) === undefined)
        .map(({ name }) => `${entry.pathKey} ${name}`)
    );
    expect(open).toEqual(['config set value', 'repo exec cmd']);
  });
});

describe('the shown line', () => {
  const line = (params: Record<string, unknown>, positionals: Record<string, unknown> = {}) =>
    cliLineOf({ pathKey: 'thing do', params, positionals });

  it('has an empty value, of an option and of an argument', () => {
    expect(line({ label: '' })).toBe("rdc thing do --label=''");
    expect(line({ label: 'x' }, { ref: '' })).toBe("rdc thing do '' --label x");
    expect(line({ label: undefined, all: false, some: true })).toBe('rdc thing do --some');
  });

  it('has a value that begins with a dash as a value', () => {
    expect(line({ label: '--yes' })).toBe('rdc thing do --label=--yes');
    expect(line({ label: 'x' }, { ref: '--yes now' })).toBe(
      "rdc thing do --label x -- '--yes now'"
    );
  });

  it('has every character to be seen, a line break and a tab as they are', () => {
    expect(line({}, { ref: 'a\u001b[0mb' })).toBe("rdc thing do $'a\\x1b[0mb'");
    expect(line({}, { ref: "it's\u200b\\" })).toBe("rdc thing do $'it\\'s\\u200b\\\\'");
    expect(line({}, { ref: 'a\n\tb' })).toBe("rdc thing do 'a\n\tb'");
    expect(asSeen('\u{e0041}')).toBe('\\U000e0041');
  });

  it.each([
    '2028',
    '2029',
    '00a0',
    '1680',
    '2003',
    '202f',
    '205f',
    '3000',
    '3164',
    '115f',
    '1160',
    'ffa0',
    '034f',
    '2800',
    '17b4',
    'fe0f',
  ])('has a blank or a line end that is not the plain one as its number: %s', (code) => {
    const character = String.fromCodePoint(Number.parseInt(code, 16));
    expect(line({}, { ref: `a${character}b` })).toBe(`rdc thing do $'a\\u${code}b'`);
    expect(line({ label: character })).toBe(`rdc thing do --label $'\\u${code}'`);
  });

  it('has the letters of every language as they are, with plain blanks between them', () => {
    const text = 'Größe 你好 한글 हिन्दी عربي';
    expect(line({}, { ref: text })).toBe(`rdc thing do '${text}'`);
  });
});

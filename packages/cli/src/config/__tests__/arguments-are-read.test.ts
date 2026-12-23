/**
 * A command may not take an argument or an option and ignore it.
 *
 * `repo admin archive purge <name>` took the name as `_name`, never looked at it, and deleted every archived record with
 * its disk key. TypeScript and the linter are content with an unused parameter that starts with an underscore, and the
 * help text, the docs and the MCP tool all promised what the code did not do. This reads the handler that Commander
 * really runs, for every registered command, and requires each positional to be used in it; and it requires each option
 * to be read somewhere in the source. What it cannot see is a value that is handed on and ignored further down.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command, type Option } from 'commander';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

type Handler = (...args: never[]) => unknown;
const handlers = new Map<Command, Handler>();

// Patched before the CLI registers anything: Commander keeps only a wrapper of the handler it was given.
const originalAction = Command.prototype.action;
Command.prototype.action = function patched(this: Command, fn: Handler) {
  handlers.set(this, fn);
  return originalAction.call(this, fn as never);
} as typeof originalAction;

/** The parameters and the body of a function's source, the parameters split at the top-level commas. */
function partsOf(fn: Handler): { params: string[]; body: string } {
  const text = fn.toString();
  const open = text.indexOf('(');
  const depths: number[] = [];
  let depth = 0;
  for (const char of text.slice(open)) {
    if ('([{'.includes(char)) depth += 1;
    if (')]}'.includes(char)) depth -= 1;
    depths.push(depth);
    if (depth === 0) break;
  }
  const close = open + depths.length;
  const list = [...text.slice(open, close)]
    .map((char, i) => (char === ',' && depths[i] === 1 ? '\0' : char))
    .slice(1, -1)
    .join('');
  return {
    params: list
      .split('\0')
      .map((param) => param.trim())
      .filter(Boolean),
    body: text.slice(close),
  };
}

/** The positionals of `command` its handler does not use, by name. */
function ignoredPositionals(command: Command, fn: Handler): string[] {
  const { params, body } = partsOf(fn);
  // A handler that reads `this.args` or `arguments` needs no parameter for them.
  if (/\bthis\.args\b|\barguments\b|\.args\b/.test(body)) return [];
  return command.registeredArguments
    .filter((_argument, i) => {
      const param = params[i]?.replace(/^\.\.\./, '').replace(/\s*=[\s\S]*$/, '');
      if (param === undefined) return !params.some((p) => p.startsWith('...'));
      return (
        /^[\w$]+$/.test(param) &&
        !new RegExp(`(?<![\\w$.])${param.replace('$', '\\$')}(?![\\w$])`).test(body)
      );
    })
    .map((argument) => argument.name());
}

/** The source without comments, `.option(...)` declarations and type members: what is left can only be a use. */
function usesIn(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '')
    .replace(/\.(?:requiredOption|option)\(\s*'[^']*'/g, '')
    .replace(/^\s*\w+\??:\s*[\w'| [\]<>]+;$/gm, '');
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.includes('.generated.') ? [full] : [];
  });
}

const MEMBER = /(?<!['"`][\w.-]*)\.([A-Za-z]\w*)/g;
const WORD_STRING = /['"]([A-Za-z]\w*)['"]/g;
const DESTRUCTURED = /\{([^{}]*)\}\s*(?:=|:\s*\w)/g;
const FIELD = /(?:^|,)\s*([A-Za-z]\w*)/g;

/**
 * Every name read off an object, `x.name` or `{ name } = x`. A name in a string counts too, for the tables that map
 * options (`['memoryMax', 'memory_max']`), but only in the files that declare the option: elsewhere it is just a word.
 */
function readNames(sources: string[], withStrings = true): Set<string> {
  const names: string[] = [];
  for (const uses of sources.map(usesIn)) {
    names.push(...[...uses.matchAll(MEMBER)].map((m) => m[1]));
    if (withStrings) names.push(...[...uses.matchAll(WORD_STRING)].map((m) => m[1]));
    for (const [, fields] of uses.matchAll(DESTRUCTURED)) {
      names.push(...[...fields.matchAll(FIELD)].map((m) => m[1]));
    }
  }
  return new Set(names);
}

function allCommands(root: Command): Command[] {
  return [root, ...root.commands.flatMap(allCommands)];
}

function pathOf(command: Command): string {
  const names: string[] = [];
  for (let c: Command | null = command; c?.parent; c = c.parent) names.unshift(c.name());
  return names.join(' ');
}

const { cli } = await import('../../cli.js');
const commands = allCommands(cli);
const sources = sourceFiles(SRC).map((file) => fs.readFileSync(file, 'utf8'));
const readAnywhere = readNames(sources, false);

function isRead(option: Option): boolean {
  const name = option.attributeName();
  if (readAnywhere.has(name)) return true;
  const declaring = sources.filter((source) => source.includes(`'${option.flags}'`));
  return readNames(declaring).has(name);
}

describe('a command reads what it takes', () => {
  it('sees the handlers of the real command tree', () => {
    // A patch that no longer catches the registrations would make everything below pass on nothing.
    expect(commands.filter((c) => handlers.has(c)).length).toBeGreaterThan(200);
  });

  it('uses every positional in its handler', () => {
    const ignored = commands.flatMap((command) => {
      const fn = handlers.get(command);
      return fn
        ? ignoredPositionals(command, fn).map((name) => `${pathOf(command)} <${name}>`)
        : [];
    });
    expect(ignored).toEqual([]);
  });

  it('reads every option somewhere in the source', () => {
    const ignored = commands.flatMap((command) =>
      command.options
        .filter((option) => !isRead(option))
        .map((option) => `${pathOf(command)} ${option.long}`)
    );
    expect(ignored).toEqual([]);
  });
});

describe('the check itself', () => {
  const plant = (fn: Handler, ...args: string[]): string[] => {
    const command = new Command('planted');
    for (const name of args) command.argument(name);
    command.action(fn as never);
    return ignoredPositionals(command, fn);
  };

  it('catches the purge that took a name and ignored it', () => {
    expect(
      plant(((_name: string, options: { yes?: boolean }) => options.yes) as Handler, '[name]')
    ).toEqual(['name']);
  });

  it('catches a positional the handler has no parameter for', () => {
    expect(plant((() => undefined) as Handler, '<ref>')).toEqual(['ref']);
    expect(plant(((ref: string) => ref) as Handler, '<ref>', '<target>')).toEqual(['target']);
  });

  it('is not satisfied by a property or a longer name that looks the same', () => {
    expect(
      plant(
        ((_name: string, o: { _name: string; _names: string }) => o._name + o._names) as Handler,
        '<name>'
      )
    ).toEqual(['name']);
  });

  it('accepts a used, a defaulted, a destructured and a rest parameter', () => {
    expect(plant(((ref: string) => ref) as Handler, '<ref>')).toEqual([]);
    expect(plant(((ref = 'x') => ref) as Handler, '[ref]')).toEqual([]);
    expect(plant((([first]: string[]) => first) as Handler, '<refs...>')).toEqual([]);
    expect(plant(((...all: string[]) => all) as Handler, '<a>', '<b>')).toEqual([]);
  });

  it('does not take a declaration, a type member or a comment for a use', () => {
    const declared = `
      /** Clears options.resetHome. */
      interface O { command?: string;
        resetHome?: boolean;
      }
      // options.resetHome
      term.option('--reset-home', t('options.resetHome'));`;
    expect(readNames([declared]).has('resetHome')).toBe(false);
    expect(readNames([`${declared}\nif (options.resetHome) reset();`]).has('resetHome')).toBe(true);
    expect(readNames(['const { resetHome } = options;']).has('resetHome')).toBe(true);
  });
});

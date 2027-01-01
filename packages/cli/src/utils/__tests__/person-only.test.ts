/**
 * Every refusal that means "only a person at a terminal" ends the same way: a person runs the command in a terminal of their own. It
 * names no admin and no report of a fault. The texts are found in the catalog by their words, so a new one is in the group by itself.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../i18n/locales/en/cli.json' with { type: 'json' };
import { errorFromWire, errorToWire } from '../../services/executor/daemon/wire-error.js';
import { withoutPasskey } from '../approved-run.js';
import type { CliExitError } from '../cli-exit-error.js';
import { handleError, setOutputFormat } from '../errors.js';
import { personOnly, personOnlyValue } from '../person-only.js';
import { CONFIRM_CONTEXT, promptRefusal } from '../prompt-refusal.js';

const ENDING = 'A person runs this command in a terminal of their own.';
const SRC = join(import.meta.dirname, '../..');

const SAYS_PERSON =
  /only a person|agents cannot|is for a person|needs a person|for a person to (say|decide)|an? AI (agent )?(cannot|at a terminal does not)|an AI agent has to prove|would leave that policy behind/i;

/** Texts of the catalog with these words that refuse nothing by themselves. */
const NO_REFUSAL: ReadonlySet<string> = new Set([
  // Help of a command or an option.
  ...['commands.config.prune.purgeArchivedOption', 'commands.config.delete.description'],
  ...['commands.machine.deprovision.description', 'commands.repo.up.optionTakeNetworkBack'],
  ...['commands.repo.policy.set.lineageOption', 'commands.repo.policy.set.workersOption'],
  ...['commands.repo.admin.archive.purge.description', 'commands.telemetry.on.description'],
  ...['commands.repo.admin.orphan.adopt.description', 'commands.repo.ownPort.description'],
  'commands.config.field.rotate.description',
  // Part of a sentence about a machine, and a reason in a list of commands.
  ...['commands.repo.delete.configIsOldForAi', 'commands.repo.delete.wordsForPerson'],
  'commands.proxyBlocked.repoAdminOrphanAdopt',
  // It names the command that an AI runs instead.
  'errors.agent.dedicatedWrapper',
]);

/** Texts that reach their refusal through a variable; each has a test of its own ending. */
const BY_VARIABLE: Readonly<Record<string, string>> = {
  'commands.repo.undelete.movedUnknown': 'commands/repo-undelete.ts',
  'commands.repo.ownPort.refusal.reserved': 'commands/repo-own-port.ts',
};

function textsIn(node: object, path: string[] = []): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[[...path, key].join('.'), value] as [string, string]]
      : textsIn(value as object, [...path, key])
  );
}
const group = textsIn(en)
  .filter(([key, text]) => SAYS_PERSON.test(text) && !NO_REFUSAL.has(key))
  // A person can allow these beforehand with a variable, and the text says how.
  .filter(([, text]) => !text.includes('REDIACC_ALLOW_'))
  .map(([key]) => key);

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts') && !name.includes('__tests__'))
  .map((name) => ({ name, code: readFileSync(join(SRC, name), 'utf8') }));

/** The places that use the text `key`, each with the call around it; `withoutPasskey` takes the request before the text. */
const usesOf = (key: string) => {
  const text = `t\\(\\s*'${key.replaceAll('.', '\\.')}'`;
  const call = new RegExp(`(\\w+)\\(\\s*(?:request,\\s*)?${text}`, 'g');
  return sources.flatMap(({ name, code }) =>
    [...code.matchAll(call)].map(([, by]) => ({ name, call: by }))
  );
};

describe('the group of refusals for a person', () => {
  it('is found by its words', () => {
    expect(group.length).toBeGreaterThan(20);
    expect(group).toContain('commands.repo.delete.oldDisk.agentRefused');
    expect(group).toContain('errors.agent.takeBackByPerson');
  });

  it.each(group.filter((key) => !(key in BY_VARIABLE)))('%s has the one ending', (key) => {
    const uses = usesOf(key);
    expect(uses.length).toBeGreaterThan(0);
    for (const { name, call } of uses) {
      expect(`${name}: ${call}`).toMatch(/: (personOnly(Value)?|withoutPasskey)$/);
    }
  });

  it('holds for a served request without the passkey, whatever its code', () => {
    const proof = { sealed: true, approved: false };
    for (const agent of [false, true]) {
      const refusal = withoutPasskey({ agent, proof }, 'words');
      const { guidance, forPerson } = personOnly('words');
      expect(refusal).toMatchObject({ guidance, forPerson });
    }
  });

  it.each(Object.entries(BY_VARIABLE))('%s is refused with it too', (key, name) => {
    expect(group).toContain(key);
    expect(sources.find((source) => source.name === name)?.code).toContain('throw personOnly(said');
  });

  it('no list keeps a text that has gone', () => {
    const keys = new Set(textsIn(en).map(([key]) => key));
    expect([...NO_REFUSAL].filter((key) => !keys.has(key))).toEqual([]);
  });
});

describe('what is shown', () => {
  let shown = '';
  beforeEach(() => {
    shown = '';
    const keep = (...words: unknown[]) => {
      shown += `${String(words[0])}\n`;
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(keep);
    vi.spyOn(process.stderr, 'write').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(keep);
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
  });
  afterEach(() => {
    setOutputFormat('table');
    vi.restoreAllMocks();
  });

  const refusals: [string, () => CliExitError, number][] = [
    ['a refusal', () => personOnly('Only a person may.'), 4],
    ['a refused value', () => personOnlyValue('Only a person may.'), 2],
    ['one with a code of its own', () => personOnly('No.', { code: 'STATE_MISMATCH' }), 12],
    // From the daemon it comes over a socket.
    ['one of the daemon', () => errorFromWire(errorToWire(personOnly('No.'))) as CliExitError, 4],
  ];

  it.each(
    refusals.flatMap(([what, make, code]) =>
      (['table', 'json'] as const).map((format) => ({ what, make, code, format }))
    )
  )('$what as $format: the ending, no admin and no report', ({ make, code, format }) => {
    setOutputFormat(format);
    expect(() => handleError(make())).toThrow(`exit ${code}`);
    expect(shown).toContain(ENDING);
    expect(shown).not.toMatch(/admin|feedback|--help/);
  });

  it('control: a missing right names the admin and the report', async () => {
    setOutputFormat('json');
    const { CliExitError: Plain } = await import('../cli-exit-error.js');
    expect(() => handleError(new Plain('PERMISSION_DENIED', 'No.'))).toThrow('exit 4');
    expect(shown).toMatch(/contact admin/);
    expect(shown).toContain('feedback report --last');
  });
});

it('a question that nobody can answer names the person beside --yes', () => {
  const refusal = promptRefusal(CONFIRM_CONTEXT, 'Go on?');
  expect(refusal).toContain('Use --yes to auto-confirm');
  expect(refusal).toContain('Otherwise a person runs this command in a terminal of their own.');
  expect(refusal).not.toMatch(/admin|feedback/);
});

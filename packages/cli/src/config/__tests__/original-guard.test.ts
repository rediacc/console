/**
 * App commands are judged by the app they change: every served command that takes an app and is no read either carries the rule
 * for originals (`grandGuard`) or stands below with the reason why it does not. A new command turns this red until it has one of
 * the two. The marks are read from the metadata of this tree, whichever contract was generated last.
 */

import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { isGrandGuarded } from '../../services/policy/grand-guard.js';
import { isReadOnlyCommand } from '../../services/serve/policy.js';
import { decisionCommandOf } from '../../utils/command-policy-refusal.js';
import { COMMAND_METADATA } from '../command-metadata.js';

const UNGUARDED: Readonly<Record<string, string>> = {
  'backup check': 'reads the backups of the app, and restores into a folder of its own',
  'backup reconcile': 'sets the count of the account right; no app and no backup is changed',
  'backup repair': 'replaces damaged pieces of the backups; the app is not touched',
  'backup run': 'runs what the owner set up as a schedule',
  'backup snapshot': 'reads the app; the options that change it are guarded one by one',
  'backup toc-key sync': 'puts the public key for listings beside the app; its data is not touched',
  'machine restart-services': 'a command of the whole server, judged by its approval level',
  'plan refresh': 'asks for the licence of the app again',
  'repo canary status': 'reads the share of a trial',
  'repo exact-browse status': 'reads one setting',
  'repo fork': 'reads the app and writes a new copy',
  'repo policy get': 'reads the settings',
  'repo privilege show': 'reads the rights',
  'repo undelete': 'brings a deleted app back beside what is there, and starts nothing',
  'stack propose': 'reads the containers of the app',
};

/** The word for an app in the label of a slot that has no kind of its own. */
const APP = /\brepo(sitor(y|ies))?\b/i;

function takesApp({ repoOption, repoPositional, positionals }: ContractCommand): boolean {
  if (repoOption || repoPositional) return true;
  return positionals.some(
    ({ kind, label }) => kind === 'repo-ref' || (kind === 'plain' && APP.test(label))
  );
}

const candidates = CLI_CONTRACT.commands.filter(
  (command) =>
    command.proxyCapable &&
    !command.proxyBlockedReason &&
    !isReadOnlyCommand(command) &&
    takesApp(command)
);
const isGuarded = (pathKey: string) => COMMAND_METADATA[pathKey]?.grandGuard === true;

describe('the rule for originals', () => {
  it('holds for every served command that changes the app it takes', () => {
    const open = candidates
      .map(({ pathKey }) => pathKey)
      .filter((pathKey) => !isGuarded(pathKey) && !(pathKey in UNGUARDED));
    expect(open).toEqual([]);
  });

  it('has no exception that is guarded, that is gone, or that takes no app', () => {
    const known = new Set(candidates.map(({ pathKey }) => pathKey));
    const stale = Object.keys(UNGUARDED).filter(
      (pathKey) => isGuarded(pathKey) || !known.has(pathKey)
    );
    expect(stale).toEqual([]);
  });

  it('control: finds a command by its slot, by its option and by the word in a label', () => {
    const found = candidates.map(({ pathKey }) => pathKey);
    for (const pathKey of ['repo up', 'machine restart-services', 'repo route reset']) {
      expect(found).toContain(pathKey);
    }
  });

  it.each([
    [{}, false],
    [{ 'dry-run': true, cold: false }, false],
    [{ cold: true }, true],
    [{ 'accept-identity-change': true }, true],
  ])('of a backup with %o: %s', (params, guarded) => {
    expect(isGrandGuarded(getCommand('backup snapshot'), params)).toBe(guarded);
  });

  it.each(CLI_CONTRACT.commands.filter(({ readsGrandOnly }) => readsGrandOnly))(
    'counts `$pathKey` as a change where the options of the run are not seen',
    (command) => {
      expect(isGrandGuarded(command, undefined)).toBe(true);
      expect(isGrandGuarded(command, {})).toBe(false);
      expect(decisionCommandOf(command.pathKey, command, undefined).grandGuard).toBe(true);
      expect(decisionCommandOf(command.pathKey, undefined, undefined).grandGuard).toBe(true);
    }
  );
});

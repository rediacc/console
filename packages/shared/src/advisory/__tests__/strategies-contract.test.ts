import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import { FIX_STRATEGIES } from '../strategies.js';

/**
 * RV6 of PLAN-ai-security-fixes-mobile: every verb the strategy catalogue names is a command the
 * CLI contract carries, so the fix prompt never offers a strategy whose verbs the executor cannot
 * run, and the flags the catalogue's steps rely on (Design G and G4) exist on those commands.
 */
const byPathKey = new Map(CLI_CONTRACT.commands.map((c) => [c.pathKey, c]));

function missingVerbs(verbs: readonly string[]): string[] {
  return verbs.filter((verb) => !byPathKey.has(verb));
}

/** The flags Design G's verb sequences and the egress and read-only questions (G4) pass. */
const STEP_FLAGS: Record<string, readonly string[]> = {
  'repo fork': ['tag', 'immutable', 'up', 'read-only'],
  'repo freeze': ['maintenance-page', 'max'],
  'repo route switch': ['to'],
  'repo policy set': ['egress'],
  'repo down': ['checkpoint'],
  'repo canary create': ['image', 'weight'],
  'backup restore': ['at'],
};

/** Every `<command> --flag` the catalogue's own text writes (a rollback line, a note), by contract command. */
function writtenFlags(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const strategy of FIX_STRATEGIES) {
    const text = [strategy.title, strategy.rollback, strategy.notes, strategy.dataLoss.reason].join(
      '\n'
    );
    for (const pathKey of byPathKey.keys()) {
      const pattern = new RegExp(`${pathKey}(?: [a-z][a-z-]*)* --([a-z][a-z-]*)`, 'g');
      for (const match of text.matchAll(pattern)) {
        const flags = found.get(pathKey) ?? new Set<string>();
        flags.add(match[1] as string);
        found.set(pathKey, flags);
      }
    }
  }
  return found;
}

/** STEP_FLAGS commands the catalogue does not list as strategy verbs: the CLI fix prompt asks them. */
const ASKED_OUTSIDE_THE_CATALOGUE = new Set(['repo policy set', 'backup restore']);

describe('FIX_STRATEGIES against the CLI contract', () => {
  it('names only verbs the contract carries', () => {
    for (const strategy of FIX_STRATEGIES) {
      expect(missingVerbs(strategy.verbs), strategy.id).toEqual([]);
    }
  });

  it('reports a verb the contract does not carry (control)', () => {
    expect(missingVerbs(['repo fork', 'repo teleport'])).toEqual(['repo teleport']);
  });

  it('finds every flag the strategy steps pass on its command', () => {
    for (const [pathKey, flags] of Object.entries(STEP_FLAGS)) {
      const command = byPathKey.get(pathKey);
      expect(command, pathKey).toBeDefined();
      const longs = new Set((command?.options ?? []).map((o) => o.long));
      for (const flag of flags) expect(longs.has(flag), `${pathKey} --${flag}`).toBe(true);
    }
  });

  it('keeps STEP_FLAGS tied to the catalogue: each verb is one a strategy runs', () => {
    const verbs = new Set(FIX_STRATEGIES.flatMap((s) => [...s.verbs]));
    for (const pathKey of Object.keys(STEP_FLAGS)) {
      const known = verbs.has(pathKey) || ASKED_OUTSIDE_THE_CATALOGUE.has(pathKey);
      expect(known, `${pathKey} is in no strategy's verbs`).toBe(true);
    }
  });

  it('finds every flag the catalogue text writes after a verb, and the control sees one', () => {
    const written = writtenFlags();
    // Control: the extraction reads at least the backup restore flag the S6 rollback names.
    expect(written.get('backup restore')).toEqual(new Set(['at']));
    for (const [pathKey, flags] of written) {
      const longs = new Set((byPathKey.get(pathKey)?.options ?? []).map((o) => o.long));
      for (const flag of flags) expect(longs.has(flag), `${pathKey} --${flag}`).toBe(true);
    }
  });
});

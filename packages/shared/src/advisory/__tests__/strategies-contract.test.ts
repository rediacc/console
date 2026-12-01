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
});

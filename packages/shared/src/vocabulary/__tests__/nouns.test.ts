import { describe, expect, it } from 'vitest';
import {
  cliPathOf,
  isReservedPath,
  nounForCliPath,
  RESERVED_NOUNS,
  topLevelCliNouns,
  VOCABULARY,
} from '../index.js';

describe('vocabulary noun table', () => {
  it('gives every row a unique id', () => {
    const ids = VOCABULARY.map((noun) => noun.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('binds every CLI path to one row only', () => {
    const paths = VOCABULARY.map(cliPathOf).filter((p): p is string => p !== undefined);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('shares a portal route only where two rows are one page: repositories and the console', () => {
    const byRoute = new Map<string, string[]>();
    for (const noun of VOCABULARY) {
      if (noun.portalRoute)
        byRoute.set(noun.portalRoute, [...(byRoute.get(noun.portalRoute) ?? []), noun.id]);
    }
    const shared = [...byRoute.values()].filter((ids) => ids.length > 1);
    expect(shared).toEqual([['repositories', 'console']]);
  });

  it('leaves every reserved noun unused', () => {
    const used = VOCABULARY.map(cliPathOf).filter((p): p is string => p !== undefined);
    expect(used.filter(isReservedPath)).toEqual([]);
  });

  it('lists each reserved noun once, with a reason', () => {
    const paths = RESERVED_NOUNS.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const reserved of RESERVED_NOUNS) expect(reserved.reason.trim()).not.toBe('');
  });

  it('gives a portal row its label key and route, and a cli-only row neither', () => {
    for (const noun of VOCABULARY) {
      if (noun.cli.kind === 'cli-only') {
        expect(noun.portalLabelKey, noun.id).toBeUndefined();
        expect(noun.portalRoute, noun.id).toBeUndefined();
      } else {
        expect(noun.portalLabelKey, noun.id).toMatch(/^[A-Za-z]+:[A-Za-z.]+$/);
        expect(noun.portalRoute, noun.id).toMatch(/^\/account(\/|$)/);
      }
    }
  });

  it('carries a reason on every one-sided row', () => {
    for (const noun of VOCABULARY) {
      if (noun.cli.kind !== 'cli') expect(noun.cli.reason.trim(), noun.id).not.toBe('');
    }
  });

  it('names the renamed nouns of the plan', () => {
    expect(nounForCliPath('vault')?.id).toBe('configStorage');
    expect(nounForCliPath('plan')?.id).toBe('subscription');
    expect(nounForCliPath('provider')?.id).toBe('providers');
    expect(nounForCliPath('server cert')?.id).toBe('delegationCerts');
    expect(nounForCliPath('vault rotate-key')?.id).toBe('configRotateKey');
    for (const noun of ['auth', 'plan', 'vault', 'provider', 'notices', 'legal']) {
      expect(topLevelCliNouns().has(noun), noun).toBe(true);
    }
  });

  it('refuses the retired paths and the paths under them', () => {
    for (const path of [
      'subscription',
      'subscription login',
      'credits',
      'config remote enable',
      'config rotate-cek',
      'machine provider add',
      'machine infra cert pull',
      'repo permission grant',
      'cert',
    ]) {
      expect(isReservedPath(path), path).toBe(true);
    }
    expect(isReservedPath('config')).toBe(false);
    expect(isReservedPath('credits-x')).toBe(false);
  });
});

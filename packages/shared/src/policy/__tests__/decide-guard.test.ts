/**
 * decide() under the signed reversibility table (PLAN-sma-guardrails GR7, operator rulings
 * ASKED:2026-12-18T20:47Z and 20:49Z): the fork hint of a ref that does not parse (K2), the
 * wildcard opt-in refused for an agent, a pre-approval standing in for a click but never a tap,
 * and the GUID rule for grand or fork.
 */
import { describe, expect, it } from 'vitest';
import { type DecisionContext, decide, repoStateOfRecord } from '../decide.js';
import { repoLineageOf } from '../repo-lineage.js';

const ctx = (patch: Partial<DecisionContext> = {}): DecisionContext => ({
  principal: { kind: 'agent', userEmail: 'owner@example.com', orgRole: 'owner' },
  command: { pathKey: 'repo merge', grandGuard: true, destructive: true, grandApproval: 'tap' },
  target: { repo: { name: 'mail', state: 'grand' }, isOpsVm: false },
  policy: null,
  overrides: { grandRepos: ['mail'], clusterOps: null, source: 'env' },
  confirmation: { granted: false },
  ...patch,
});

const NO_OPT_IN: DecisionContext['overrides'] = {
  grandRepos: null,
  clusterOps: null,
  source: 'none',
};

describe('the fork hint (K2)', () => {
  it('advises the placeholder when the name does not parse', () => {
    const got = decide(
      ctx({
        target: { repo: { name: 'mail; rm -rf /', state: 'unresolved' }, isOpsVm: false },
        overrides: NO_OPT_IN,
      })
    );
    expect(got.code).toBe('AGENT_OPT_IN_MISSING');
    expect(got.next).toEqual({ run: 'rdc repo fork <name> --tag <tag>' });
  });

  it('repeats a name that parses', () => {
    const got = decide(ctx({ overrides: NO_OPT_IN }));
    expect(got.next).toEqual({ run: 'rdc repo fork mail --tag <tag>' });
  });
});

describe('a repo the config does not name', () => {
  const target: DecisionContext['target'] = {
    repo: { name: 'nope', state: 'unresolved' },
    isOpsVm: false,
  };
  const NOT_FOUND = 'nope, a repository that was not found in this config';

  it('is refused without an opt-in as not found', () => {
    const got = decide(ctx({ target, overrides: NO_OPT_IN }));
    expect(got).toMatchObject({
      verdict: 'deny',
      code: 'AGENT_OPT_IN_MISSING',
      next: { run: 'rdc repo fork nope --tag <tag>' },
    });
    expect(got.reason).toContain(NOT_FOUND);
    expect(got.reason).not.toContain('a grand repo (not a fork)');
  });

  it('is refused by the policy ceiling as not found', () => {
    const got = decide(
      ctx({
        target,
        principal: { kind: 'human', userEmail: 'owner@example.com', orgRole: 'member' },
        policy: {
          org: { version: 1, defaults: { commands: { allow: ['*'] } } },
          locked: [],
          ignoredLocked: [],
        },
      })
    );
    expect(got).toMatchObject({ verdict: 'deny', code: 'GRAND_REPO_DENIED' });
    expect(got.reason).toContain(NOT_FOUND);
    expect(got.reason).not.toContain('a grand repo (not a fork)');
  });

  it.each(['tap', undefined] as const)('asks for confirmation as not found (tier %s)', (tier) => {
    const command = { pathKey: 'repo merge', grandGuard: true, destructive: true } as const;
    const got = decide(
      ctx({
        target,
        command: tier ? { ...command, grandApproval: tier } : command,
        overrides: { grandRepos: ['nope'], clusterOps: null, source: 'env' },
      })
    );
    expect(got.code).toBe('CONFIRMATION_REQUIRED');
    expect(got.reason).toContain(NOT_FOUND);
  });

  it('never counts as a fork: a fork passes where it is refused', () => {
    const fork: DecisionContext['target'] = {
      repo: { name: 'nope', state: 'fork' },
      isOpsVm: false,
    };
    expect(decide(ctx({ target: fork, overrides: NO_OPT_IN })).verdict).toBe('allow');
    expect(decide(ctx({ target, overrides: NO_OPT_IN })).verdict).toBe('deny');
  });

  it('leaves a command that names no repo with the grand sentence (control)', () => {
    const got = decide(ctx({ target: { isOpsVm: false }, overrides: NO_OPT_IN }));
    expect(got.reason).toContain('a grand repo (not a fork)');
  });
});

describe('the fork hint of a command that makes a repo', () => {
  const restoreInto = (state: 'unresolved' | 'grand') =>
    decide(
      ctx({
        command: { pathKey: 'backup restore', grandGuard: true, createsGrand: true },
        target: { repo: { name: 'mail-restored', state }, isOpsVm: false },
        overrides: NO_OPT_IN,
      })
    );

  it('is left out for a name with no record: there is nothing to fork', () => {
    // No record is also what a failed lookup leaves, so an unknown name gets no advice either.
    const got = restoreInto('unresolved');
    expect(got).toMatchObject({ verdict: 'deny', code: 'AGENT_OPT_IN_MISSING' });
    expect(got.next).toBeUndefined();
    expect(got.reason).toContain('would create mail-restored, a new grand repo (not a fork)');
    expect(got.reason).not.toContain('was not found');
  });

  it('is left out as well when the policy refuses the name', () => {
    const got = decide(
      ctx({
        command: { pathKey: 'backup restore', grandGuard: true, createsGrand: true },
        target: { repo: { name: 'mail-restored', state: 'unresolved' }, isOpsVm: false },
        policy: {
          org: { version: 1, defaults: { commands: { allow: ['*'] }, allowGrandRepos: false } },
          locked: [],
          ignoredLocked: [],
        },
      })
    );
    expect(got).toMatchObject({ verdict: 'deny', code: 'GRAND_REPO_DENIED' });
    expect(got.next).toBeUndefined();
  });

  it('control: stays for a repo that exists', () => {
    expect(restoreInto('grand').next).toEqual({ run: 'rdc repo fork mail-restored --tag <tag>' });
  });
});

describe('a wildcard opt-in', () => {
  /** The product AI's opt-in: an agent grant row (rdc serve, the AI chat tools, remote MCP). */
  const productAi: DecisionContext['overrides'] = {
    grandRepos: '*',
    clusterOps: null,
    source: 'grant',
  };
  /** A lineage-verified REDIACC_ALLOW_GRAND_REPO=* a human set before starting a CLI agent. */
  const cliAgent: DecisionContext['overrides'] = { ...productAi, source: 'env' };
  const up = { pathKey: 'repo up', grandGuard: true, grandApproval: 'click' } as const;
  const create = {
    command: { pathKey: 'repo create', createsGrand: true, grandApproval: 'click' } as const,
    target: { repo: { name: 'shop', state: 'unresolved' as const }, isOpsVm: false },
  };

  it('is refused for the product AI changing a grand', () => {
    const got = decide(ctx({ command: up, overrides: productAi }));
    expect(got.verdict).toBe('deny');
    expect(got.code).toBe('AGENT_OPT_IN_MISSING');
    expect(got.reason).toContain('"*"');
  });

  it('is refused for the product AI creating a grand', () => {
    const got = decide(ctx({ ...create, overrides: productAi }));
    expect(got.code).toBe('AGENT_OPT_IN_MISSING');
    // The name of a repo the command would create resolves to nothing, which is no wrong name.
    expect(got.reason).toContain('would create shop, a new grand repo (not a fork)');
    expect(got.reason).not.toContain('was not found');
  });

  it('still admits a CLI agent changing a grand under a human-set environment opt-in (control)', () => {
    expect(decide(ctx({ command: up, overrides: cliAgent })).verdict).toBe('allow');
  });

  it('still admits a CLI agent creating a grand under a human-set environment opt-in (control)', () => {
    expect(decide(ctx({ ...create, overrides: cliAgent })).verdict).toBe('allow');
  });

  it('admits the product AI when the opt-in names the repo (control)', () => {
    const named = { ...productAi, grandRepos: ['mail'] };
    expect(decide(ctx({ command: up, overrides: named })).verdict).toBe('allow');
  });

  it('binds no human', () => {
    const got = decide(
      ctx({
        principal: { kind: 'human', userEmail: 'owner@example.com', orgRole: 'owner' },
        overrides: productAi,
      })
    );
    expect(got.verdict).toBe('allow');
  });
});

describe('a pre-approval against the approval tier on a grand', () => {
  it('never stands in for a tap', () => {
    const got = decide(ctx());
    expect(got.verdict).toBe('needs_confirmation');
    expect(got.code).toBe('CONFIRMATION_REQUIRED');
    expect(got.next).toEqual({ confirm: { argument: 'confirm', value: 'mail' }, tap: true });
  });

  it('keeps asking for the tap after an Approve click', () => {
    expect(decide(ctx({ confirmation: { granted: true } })).verdict).toBe('needs_confirmation');
  });

  it('allows the call after the tap', () => {
    expect(decide(ctx({ confirmation: { granted: false, tapped: true } })).verdict).toBe('allow');
  });

  it('stands in for a click, even on a destructive command', () => {
    const got = decide(
      ctx({
        command: {
          pathKey: 'repo up',
          grandGuard: true,
          destructive: true,
          grandApproval: 'click',
        },
      })
    );
    expect(got.verdict).toBe('allow');
  });

  it('needs nothing more for a free command', () => {
    const got = decide(
      ctx({ command: { pathKey: 'repo commit', grandGuard: true, grandApproval: 'none' } })
    );
    expect(got.verdict).toBe('allow');
  });

  it('asks for a tap on an unresolved repo, which counts as a grand', () => {
    const got = decide(
      ctx({
        target: { repo: { name: 'mail', state: 'unresolved' }, isOpsVm: false },
      })
    );
    expect(got.next?.tap).toBe(true);
  });

  it('leaves a fork to the caller: rule 5 does not apply', () => {
    const got = decide(
      ctx({
        target: { repo: { name: 'mail:dev', state: 'fork' }, isOpsVm: false },
        overrides: NO_OPT_IN,
      })
    );
    expect(got.verdict).toBe('allow');
  });

  it('keeps the older destructive confirmation for a command with no tier', () => {
    const got = decide(
      ctx({ command: { pathKey: 'repo delete', grandGuard: true, destructive: true } })
    );
    expect(got.verdict).toBe('needs_confirmation');
    expect(got.next).toEqual({ confirm: { argument: 'confirm', value: 'mail' } });
  });
});

describe('repoStateOfRecord', () => {
  it('decides grand or fork by the record, never by name', () => {
    const fork = { repositoryGuid: 'g2', grandGuid: 'g1', parentGuid: 'g1' };
    expect(repoStateOfRecord(fork)).toBe('fork');
    expect(repoStateOfRecord({ repositoryGuid: 'g1', grandGuid: 'g1' })).toBe('grand');
    expect(repoStateOfRecord({ repositoryGuid: 'g1' })).toBe('grand');
    expect(repoStateOfRecord({ repositoryGuid: 'g1', grandGuid: null })).toBe('grand');
    expect(repoStateOfRecord(undefined)).toBe('unresolved');
  });

  it('protects an app that carries a lineage nobody explained as a real one', () => {
    const restored = { repositoryGuid: 'g2', grandGuid: 'g1' };
    expect(repoLineageOf(restored)).toBe('unproven');
    expect(repoStateOfRecord(restored)).toBe('grand');
    expect(repoLineageOf({ ...restored, lineage: 'original' })).toBe('original');
    // A person's word that it is a copy makes it one.
    expect(repoStateOfRecord({ ...restored, lineage: 'fork' })).toBe('fork');
    // Nothing under `latest` was made by a fork, whatever lineage it carries.
    expect(repoLineageOf({ ...restored, tag: 'latest' })).toBe('original');
    expect(repoStateOfRecord({ ...restored, tag: 'latest' })).toBe('grand');
    expect(repoLineageOf({ ...restored, tag: 'old' })).toBe('unproven');
    // A person's word stands above the tag, and proof above both.
    expect(repoLineageOf({ ...restored, tag: 'latest', lineage: 'fork' })).toBe('fork');
    expect(repoLineageOf({ ...restored, tag: 'latest', parentGuid: 'g1' })).toBe('fork');
    // The proof that it was forked outweighs a word in the config.
    expect(repoLineageOf({ ...restored, parentGuid: 'g1', lineage: 'original' })).toBe('fork');
  });
});

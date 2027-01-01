/**
 * A ref the config does not name (`<repo>:<tag>` never made) stays refused like a grand, and the
 * refusal says the ref was not found instead of calling it a grand repository. It never counts as
 * a fork (VM drill 2026-12-22).
 */
import {
  type DecisionCommand,
  type DecisionContext,
  decide,
  repoStateOfRecord,
} from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { refusalError } from '../../../utils/command-policy-refusal.js';

const REF = 'drill:never-made';
const UP: DecisionCommand = { pathKey: 'repo up', grandGuard: true, destructive: true };

function refuse(
  command: DecisionCommand,
  state: 'unresolved' | 'grand',
  grandRepos: readonly string[] | null = null
) {
  const context: DecisionContext = {
    principal: { kind: 'agent', userEmail: '', orgRole: 'owner' },
    command,
    target: { repo: { name: REF, state }, isOpsVm: false },
    policy: null,
    overrides: { grandRepos, clusterOps: null, source: 'env' },
    confirmation: { granted: false },
  };
  const decision = decide(context);
  expect(decision.verdict).not.toBe('allow');
  return { decision, error: refusalError(decision, command, context.target) };
}

describe('a ref the config does not name', () => {
  it('has no record, so it is unresolved and never a fork', () => {
    expect(repoStateOfRecord(undefined)).toBe('unresolved');
  });

  it.each([
    ['AGENT_OPT_IN_MISSING', null],
    ['CONFIRMATION_REQUIRED', [REF]],
  ] as const)('is refused (%s) as not found, not as a grand repository', (code, grandRepos) => {
    const { error } = refuse(UP, 'unresolved', grandRepos);

    expect(error.details?.[0]).toBe(code);
    expect(error.message).toContain('not found');
    expect(error.message).toContain(REF);
    expect(error.details?.join('\n')).not.toContain('not a fork');
    expect(error.details?.join('\n')).not.toContain('repo fork');
  });

  it('keeps the way past for a caller whose config does not hold the repo', () => {
    expect(refuse(UP, 'unresolved').error.message).toContain(`REDIACC_ALLOW_GRAND_REPO=${REF}`);
    expect(refuse(UP, 'unresolved', [REF]).error.details).toContain(`--confirm-grand ${REF}`);
  });

  it('leaves the refusal of a real grand repository as it was', () => {
    const { error } = refuse(UP, 'grand');

    expect(error.message).not.toContain('not found');
    expect(error.details?.join('\n')).toContain('not a fork');
  });

  it('does not call the name a new repository is created under missing', () => {
    const create: DecisionCommand = { pathKey: 'repo create', createsGrand: true };

    expect(refuse(create, 'unresolved').error.message).not.toContain('not found');
  });
});

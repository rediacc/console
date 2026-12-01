import { describe, expect, it } from 'vitest';
import type { ContractCommand } from '../../cli-contract/types.js';
import { alwaysAskReasons, isDeleteCommand, runNeedsApproval, targetsGrand } from '../approval.js';

const repoEntry = (over: Partial<ContractCommand> = {}) =>
  ({
    pathKey: 'repo up',
    severity: 'caution',
    positionals: [{ name: 'repo', kind: 'repo-ref' }],
    options: [],
    ...over,
  }) as unknown as ContractCommand;

describe('runNeedsApproval', () => {
  it('a destructive command asks, a caution one does not', () => {
    expect(
      runNeedsApproval({ severity: 'destructive', pathKey: 'repo down' }, { params: {} })
    ).toBe(true);
    expect(runNeedsApproval({ severity: 'caution', pathKey: 'repo up' }, { params: {} })).toBe(
      false
    );
  });

  it('a delete command asks whatever its severity', () => {
    expect(
      runNeedsApproval({ severity: 'caution', pathKey: 'storage prune' }, { params: {} })
    ).toBe(true);
  });

  it('a preview never asks', () => {
    const entry = {
      severity: 'destructive' as const,
      pathKey: 'repo delete',
      preview: { flag: 'dry-run', polarity: 'opt-in' as const },
    };
    expect(runNeedsApproval(entry, { params: { 'dry-run': true } })).toBe(false);
    expect(runNeedsApproval(entry, { params: {} })).toBe(true);
  });
});

describe('alwaysAskReasons', () => {
  it('names a delete, a grand repo and an AI chat origin', () => {
    expect(isDeleteCommand('repo delete')).toBe(true);
    expect(isDeleteCommand('repo up')).toBe(false);
    const entry = repoEntry({ pathKey: 'repo delete' });
    expect(
      alwaysAskReasons(entry, { params: {}, positionals: { repo: 'mail' } }, 'ai-chat')
    ).toEqual(['delete', 'grand', 'ai-chat']);
    expect(alwaysAskReasons(repoEntry(), { params: {}, positionals: { repo: 'mail:t1' } })).toEqual(
      []
    );
  });

  it('a bare ref or the base tag is grand, a fork tag is not', () => {
    expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: 'mail' } })).toBe(true);
    expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: 'mail:base' } })).toBe(
      true
    );
    expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: 'mail:t1' } })).toBe(false);
    expect(
      targetsGrand(repoEntry({ readsGrandOnly: true }), {
        params: {},
        positionals: { repo: 'mail' },
      })
    ).toBe(false);
  });
});

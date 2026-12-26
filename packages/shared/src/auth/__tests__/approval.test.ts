import { describe, expect, it } from 'vitest';
import type { ContractCommand } from '../../cli-contract/types.js';
import { parseRef } from '../../ref/index.js';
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

  it('a machine add asks when it carries a password, masked or not, and only then', () => {
    const entry = { severity: 'caution' as const, pathKey: 'machine add' };
    const where = { ip: '203.0.113.10', user: 'root' };
    expect(runNeedsApproval(entry, { params: { ...where, password: 'x' } })).toBe(true);
    expect(runNeedsApproval(entry, { params: { ...where, password: '' } })).toBe(true);
    expect(runNeedsApproval(entry, { params: where })).toBe(false);
    const other = { severity: 'caution' as const, pathKey: 'repo up' };
    expect(runNeedsApproval(other, { params: { password: 'x' } })).toBe(false);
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

  it('an unparseable ref fails closed as grand, in a positional and in a repo option', () => {
    const bad = 'a:b:c:d';
    expect(() => parseRef(bad)).toThrow();
    expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: bad } })).toBe(true);
    const optionEntry = repoEntry({
      positionals: [],
      options: [{ long: 'repo', kinds: ['repo'] }],
    } as unknown as Partial<ContractCommand>);
    expect(targetsGrand(optionEntry, { params: { repo: bad } })).toBe(true);
    expect(targetsGrand(optionEntry, { params: { repo: 'mail:t1' } })).toBe(false);
  });

  it('a repo value the check cannot read fails closed as grand, an absent one does not', () => {
    const optionEntry = repoEntry({
      positionals: [],
      options: [{ long: 'repo', kinds: ['repo'] }],
    } as unknown as Partial<ContractCommand>);
    for (const unreadable of [42, true, { name: 'mail' }, '', ['mail:t1', 7]]) {
      expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: unreadable } })).toBe(
        true
      );
      expect(targetsGrand(optionEntry, { params: { repo: unreadable } })).toBe(true);
    }
    for (const absent of [undefined, null]) {
      expect(targetsGrand(repoEntry(), { params: {}, positionals: { repo: absent } })).toBe(false);
      expect(targetsGrand(optionEntry, { params: { repo: absent } })).toBe(false);
    }
    expect(targetsGrand(optionEntry, { params: {} })).toBe(false);
  });

  it('an array-valued repo argument is grand when any element is', () => {
    const optionEntry = repoEntry({
      positionals: [],
      options: [{ long: 'repo', kinds: ['repo'] }],
    } as unknown as Partial<ContractCommand>);
    expect(targetsGrand(optionEntry, { params: { repo: ['mail:t1', 'mail'] } })).toBe(true);
    expect(targetsGrand(optionEntry, { params: { repo: ['mail:t1', 'web:t2'] } })).toBe(false);
    expect(targetsGrand(optionEntry, { params: { repo: [] } })).toBe(false);
  });

  it('the reasons ignore a preview that runNeedsApproval honours', () => {
    const entry = repoEntry({
      pathKey: 'repo delete',
      severity: 'destructive',
      preview: { flag: 'dry-run', polarity: 'opt-in' },
    } as unknown as Partial<ContractCommand>);
    const request = { params: { 'dry-run': true }, positionals: { repo: 'mail:t1' } };
    expect(runNeedsApproval(entry, request)).toBe(false);
    expect(alwaysAskReasons(entry, request)).toEqual(['delete']);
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

  it('a cold or identity-changing run of a readsGrandOnly command on a grand ref is grand', () => {
    const snapshot = repoEntry({
      pathKey: 'backup snapshot',
      readsGrandOnly: true,
      options: [{ long: 'cold' }, { long: 'accept-identity-change' }],
    } as unknown as Partial<ContractCommand>);
    const grandRef = { repo: 'mail' };
    expect(targetsGrand(snapshot, { params: { cold: true }, positionals: grandRef })).toBe(true);
    expect(
      targetsGrand(snapshot, { params: { 'accept-identity-change': true }, positionals: grandRef })
    ).toBe(true);
    // Control: a plain snapshot of the grand and a cold one of a fork are not grand.
    expect(targetsGrand(snapshot, { params: {}, positionals: grandRef })).toBe(false);
    expect(targetsGrand(snapshot, { params: { cold: false }, positionals: grandRef })).toBe(false);
    expect(
      targetsGrand(snapshot, { params: { cold: true }, positionals: { repo: 'mail:t1' } })
    ).toBe(false);
  });
});

describe('a first login on a machine', () => {
  const entry = {
    pathKey: 'machine add',
    severity: 'none',
    positionals: [],
    options: [{ long: 'password', valueTaking: true, sensitive: true }],
    reversibility: {
      permitKind: {
        grand: 'click',
        fork: 'click',
        when: { condition: 'first-login', tier: 'tap' },
      },
    },
  } as unknown as Parameters<typeof alwaysAskReasons>[0] & Parameters<typeof runNeedsApproval>[0];

  it('asks for a tap with a password, in a Dangerously allow window too, and not without one', () => {
    expect(runNeedsApproval(entry, { params: { password: 'x' } })).toBe(true);
    expect(alwaysAskReasons(entry, { params: { password: 'x' } })).toEqual(['first-login']);
    for (const params of [{}, { password: undefined }]) {
      expect(runNeedsApproval(entry, { params })).toBe(false);
      expect(alwaysAskReasons(entry, { params })).toEqual([]);
    }
    // An empty password is refused by the command itself; until then the stricter answer holds.
    expect(alwaysAskReasons(entry, { params: { password: '' } })).toEqual([]);
  });

  it('a command whose row knows no first login does not ask because of a secret', () => {
    const other = { ...entry, pathKey: 'backup target add', reversibility: undefined };
    expect(runNeedsApproval(other, { params: { password: 'x' } })).toBe(false);
  });
});

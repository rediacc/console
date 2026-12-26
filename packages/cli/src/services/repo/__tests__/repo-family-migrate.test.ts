import type { RepoFamily } from '@rediacc/shared/config-schema';
import { describe, expect, it } from 'vitest';
import { planFamilyMigration } from '../repo-family-migrate.js';

const G = 'g-0000';
const A = 'a-1111';
const B = 'b-2222';
const C = 'c-3333';

function family(tags: Record<string, Record<string, string>>): RepoFamily {
  return { grand: 'latest', tags } as unknown as RepoFamily;
}

describe('planFamilyMigration', () => {
  it('plans a grand alone as one member that is final', () => {
    const plan = planFamilyMigration('shop', family({ latest: { repositoryGuid: G } }));
    expect(plan.members.map((m) => m.repoKey)).toEqual(['shop']);
    expect(plan.pass1).toEqual([{ repoKey: 'shop', guid: G, seeds: [] }]);
    expect(plan.pass2).toEqual([{ repoKey: 'shop', guid: G, finalMember: true }]);
  });

  it('orders the grand first, then forks, and flags only the last member', () => {
    const plan = planFamilyMigration(
      'shop',
      family({
        zed: { repositoryGuid: B, parentGuid: G, grandGuid: G },
        alpha: { repositoryGuid: A, parentGuid: G, grandGuid: G },
        latest: { repositoryGuid: G },
      })
    );
    expect(plan.members.map((m) => m.repoKey)).toEqual(['shop', 'shop:alpha', 'shop:zed']);
    expect(plan.pass1[1]).toEqual({ repoKey: 'shop:alpha', guid: A, seeds: [G] });
    expect(plan.pass2.map((p) => p.finalMember)).toEqual([false, false, true]);
  });

  it('puts a fork of a fork after its parent whatever the tag names', () => {
    const plan = planFamilyMigration(
      'shop',
      family({
        aaa: { repositoryGuid: C, parentGuid: B, grandGuid: G },
        zzz: { repositoryGuid: B, parentGuid: G, grandGuid: G },
        latest: { repositoryGuid: G },
      })
    );
    expect(plan.members.map((m) => m.tag)).toEqual(['latest', 'zzz', 'aaa']);
    expect(plan.members[2].depth).toBe(2);
    expect(plan.pass1[2].seeds).toEqual([B, G]);
  });

  it('refuses a cycle of parents', () => {
    expect(() =>
      planFamilyMigration(
        'shop',
        family({
          latest: { repositoryGuid: G },
          x: { repositoryGuid: A, parentGuid: B },
          y: { repositoryGuid: B, parentGuid: A },
        })
      )
    ).toThrow(/cycle/);
  });

  it('refuses a fork whose parent is missing', () => {
    expect(() =>
      planFamilyMigration(
        'shop',
        family({
          latest: { repositoryGuid: G },
          x: { repositoryGuid: A, parentGuid: 'nope' },
        })
      )
    ).toThrow(/not in the family/);
  });

  it('refuses a fork that names no parent', () => {
    expect(() =>
      planFamilyMigration(
        'shop',
        family({ latest: { repositoryGuid: G }, x: { repositoryGuid: A } })
      )
    ).toThrow(/names no parent/);
  });
});

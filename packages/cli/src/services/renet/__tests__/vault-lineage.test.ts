import { describe, expect, it } from 'vitest';
import { withLineage } from '../renet-vault-sections.js';

const configs = {
  'shop:latest': { guid: 'g', name: 'shop' },
  'shop:test': { guid: 'f', name: 'shop', grandGuid: 'g', parentGuid: 'g' },
  'back:latest': { guid: 'r', name: 'back', grandGuid: 'g' },
};

describe('the lineage a start states', () => {
  it.each(['repository_up', 'repository_mount'])('%s calls a fork a fork of its grand', (fn) => {
    expect(withLineage(fn, { repository: 'shop:test' }, configs).grand).toBe('g');
    expect(withLineage(fn, { repository: 'f' }, configs)).toMatchObject({
      grand: 'g',
      lineage_by: 'proven',
    });
  });

  it('says that a fork is proven, which outweighs whatever an older client left behind', () => {
    expect(withLineage('repository_up', { repository: 'shop:test' }, configs).lineage_by).toBe(
      'proven'
    );
    for (const repository of ['shop', 'back']) {
      expect(withLineage('repository_up', { repository }, configs)).not.toHaveProperty(
        'lineage_by'
      );
    }
  });

  it('calls an original an original in words', () => {
    expect(withLineage('repository_up', { repository: 'shop' }, configs).grand).toBe('g');
    expect(withLineage('repository_up', { repository: 'shop:latest' }, configs).grand).toBe('g');
  });

  it('says nothing about a repository the config does not know, or for another function', () => {
    expect(withLineage('repository_up', { repository: 'x' }, configs)).not.toHaveProperty('grand');
    expect(withLineage('repository_up', {}, undefined)).not.toHaveProperty('grand');
    const down = { repository: 'shop:test' };
    expect(withLineage('repository_down', down, configs)).toBe(down);
  });

  it('says nothing about a copy that was not forked: it can be a restored app', () => {
    expect(withLineage('repository_up', { repository: 'back' }, configs)).not.toHaveProperty(
      'grand'
    );
  });

  it('takes a word of a person in the config along to every machine', () => {
    const said = { x: { guid: 'r', name: 'x', grandGuid: 'g', lineage: 'original' as const } };
    expect(withLineage('repository_up', { repository: 'x' }, said)).toEqual({
      repository: 'x',
      grand: 'r',
      lineage_by: 'person',
    });
    const copy = { x: { guid: 'r', name: 'x', grandGuid: 'g', lineage: 'fork' as const } };
    expect(withLineage('repository_up', { repository: 'x' }, copy)).toMatchObject({
      grand: 'g',
      lineage_by: 'person',
    });
  });

  it('keeps the lineage the caller names', () => {
    const params = { repository: 'shop', grand: 'other' };
    expect(withLineage('repository_up', params, configs)).toBe(params);
  });

  it('calls a restored app under latest an original, as a bare statement', () => {
    const app = { 'app:latest': { guid: 'a', name: 'app', grandGuid: 'g', tag: 'latest' } };
    const stated = withLineage('repository_up', { repository: 'app' }, app);
    expect(stated.grand).toBe('a');
    expect(stated).not.toHaveProperty('lineage_by');
    const old = { 'app:old': { guid: 'a', name: 'app', grandGuid: 'g', tag: 'old' } };
    expect(withLineage('repository_up', { repository: 'app:old' }, old)).not.toHaveProperty(
      'grand'
    );
  });
});

/**
 * The repo a creating command makes, as the CLI refusal path binds it (`createdNameOf`): the
 * `nameOption` value when set (`backup restore --as`), else the name inside the artifact ref.
 * The controls keep `repo create` (no `nameOption`) on its plain positional, and an unbound
 * command on `undefined`, which `decide` refuses as grand.
 */

import { describe, expect, it } from 'vitest';
import { createdNameOf } from '../command-policy.js';

const restore = { namePositional: 'artifact-ref', nameOption: 'as' };
const create = { namePositional: 'name' };

describe('createdNameOf', () => {
  it('binds `backup restore shop@prod-1 --as shop-restored` to the --as value', () => {
    expect(createdNameOf(restore, { 'artifact-ref': 'shop@prod-1' }, { as: 'shop-restored' })).toBe(
      'shop-restored'
    );
  });

  it('binds `backup restore shop@prod-1` to the name inside the artifact ref', () => {
    expect(createdNameOf(restore, { 'artifact-ref': 'shop@prod-1' }, {})).toBe('shop');
    expect(createdNameOf(restore, { 'artifact-ref': 'shop:v2@prod-1' }, { as: '' })).toBe('shop');
  });

  it('keeps an unparseable artifact ref whole, so the verdict still sees a named target', () => {
    expect(createdNameOf(restore, { 'artifact-ref': 'a b@@c' }, {})).toBe('a b@@c');
  });

  it('leaves a command with no name bound undefined, which decide refuses as grand', () => {
    expect(createdNameOf(restore, {}, {})).toBeUndefined();
    expect(createdNameOf(create, {}, { as: 'x' })).toBeUndefined();
  });

  it('control: repo create reads its plain positional and ignores an --as it does not declare', () => {
    expect(createdNameOf(create, { name: 'shop' }, { as: 'other' })).toBe('shop');
    expect(createdNameOf(create, { name: 'shop:v2' }, {})).toBe('shop:v2');
  });
});

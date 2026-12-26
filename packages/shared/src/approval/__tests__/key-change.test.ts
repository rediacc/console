import { describe, expect, it } from 'vitest';
import { hashedStepDigest, type StepKey } from '../../advisory/step-digest.js';
import { keyChangeStep, keyChangeTargetMismatch, stepHeaderValue } from '../key-change.js';
import { hashedRaiseStep, plainValueSlots, runStepDigest } from '../request.js';

const KEY: StepKey = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 2 };

describe('key-change steps carry their targets readable', () => {
  it('a slot add travels with its store and method as tagged plain values', async () => {
    const step = await keyChangeStep('vault slot add', { storeId: 's-a', method: 'recovery' }, KEY);
    expect(step.params).toEqual({ storeId: { $plain: 's-a' }, method: { $plain: 'recovery' } });
    expect(step.keyRef).toEqual({ configId: 'cfg-1', configKeyVersion: 2 });
    expect(plainValueSlots(step)).toEqual([]);
    expect(
      keyChangeTargetMismatch(step, 'vault slot add', { storeId: 's-a', method: 'recovery' })
    ).toBeNull();
  });

  it('the raise and run digests read the same readable targets as the builder', async () => {
    const targets = { storeId: 's-a', id: 'sec-1' };
    const step = await keyChangeStep('vault machine-secret remove', targets, KEY);
    const raw = { pathKey: 'vault machine-secret remove', params: targets, positionals: {} };
    expect(await hashedRaiseStep(raw, KEY)).toEqual(step);
    expect(await runStepDigest(raw, KEY)).toBe(await hashedStepDigest(step));
  });

  it('a step for store A does not describe a change to store B', async () => {
    const step = await keyChangeStep(
      'vault slot remove',
      { storeId: 's-a', method: 'passkey' },
      KEY
    );
    expect(
      keyChangeTargetMismatch(step, 'vault slot remove', { storeId: 's-b', method: 'passkey' })
    ).toEqual({ slot: 'storeId', why: 'differs' });
    expect(
      keyChangeTargetMismatch(step, 'vault slot add', { storeId: 's-a', method: 'passkey' })
    ).toEqual({ slot: 'pathKey', why: 'differs' });
  });

  it('a setup names the organization and a deletion the store, and neither describes another', async () => {
    const setup = await keyChangeStep('vault setup', { orgId: 'o-a' }, KEY);
    expect(setup.params).toEqual({ orgId: { $plain: 'o-a' } });
    expect(keyChangeTargetMismatch(setup, 'vault setup', { orgId: 'o-a' })).toBeNull();
    expect(keyChangeTargetMismatch(setup, 'vault setup', { orgId: 'o-b' })).toEqual({
      slot: 'orgId',
      why: 'differs',
    });
    const drop = await keyChangeStep('vault store delete', { storeId: 's-a' }, KEY);
    expect(keyChangeTargetMismatch(drop, 'vault store delete', { storeId: 's-a' })).toBeNull();
    expect(keyChangeTargetMismatch(drop, 'vault store delete', { storeId: 's-b' })).toEqual({
      slot: 'storeId',
      why: 'differs',
    });
  });

  it('erasing old versions names the config, its team, every version and whether one is left, and no other list', async () => {
    const targets = {
      storeId: 's-a',
      configId: 'c-1',
      teamId: '',
      versions: '2,3',
      nothingLeft: 'false',
    };
    const step = await keyChangeStep('vault versions erase', targets, KEY);
    expect(new Set(Object.keys(step.params ?? {}))).toEqual(new Set(Object.keys(targets)));
    expect(plainValueSlots(step)).toEqual([]);
    expect(keyChangeTargetMismatch(step, 'vault versions erase', targets)).toBeNull();
    for (const [slot, other] of [
      ['storeId', 's-b'],
      ['configId', 'c-2'],
      ['teamId', 't-1'],
      ['versions', '2,3,4'],
      ['nothingLeft', 'true'],
    ]) {
      expect(
        keyChangeTargetMismatch(step, 'vault versions erase', {
          ...targets,
          [slot as string]: other,
        })
      ).toEqual({ slot, why: 'differs' });
    }
  });

  it('a store policy step names the store, the policy and both of its values', async () => {
    const targets = {
      storeId: 's-a',
      policy: 'requirePasskey',
      enabled: 'true',
      revokeNonPasskeySlots: 'false',
    } as const;
    const step = await keyChangeStep('vault policy set', targets, KEY);
    expect(keyChangeTargetMismatch(step, 'vault policy set', targets)).toBeNull();
    for (const [slot, value] of [
      ['policy', 'requireSeparateApprovalKey'],
      ['enabled', 'false'],
      ['revokeNonPasskeySlots', 'true'],
    ]) {
      expect(
        keyChangeTargetMismatch(step, 'vault policy set', { ...targets, [slot]: value })
      ).toEqual({ slot, why: 'differs' });
    }
  });

  it('a hashed or absent target is refused, and a plain value outside the targets is not wire-fit', () => {
    const hashed = {
      pathKey: 'vault rotate-key begin',
      params: { storeId: { $sha256: 'a'.repeat(64) } },
      keyRef: { configId: 'cfg-1', configKeyVersion: 2 },
    };
    expect(keyChangeTargetMismatch(hashed, 'vault rotate-key begin', { storeId: 's-a' })).toEqual({
      slot: 'storeId',
      why: 'hashed',
    });
    const absent = { ...hashed, params: {} };
    expect(keyChangeTargetMismatch(absent, 'vault rotate-key begin', { storeId: 's-a' })).toEqual({
      slot: 'storeId',
      why: 'absent',
    });
    const extra = { ...hashed, params: { storeId: { $plain: 's-a' }, secret: { $plain: 'x' } } };
    expect(plainValueSlots(extra)).toEqual([{ where: 'params', key: 'secret' }]);
    expect(keyChangeTargetMismatch(extra, 'vault rotate-key begin', { storeId: 's-a' })).toEqual({
      slot: 'secret',
      why: 'plain',
    });
    const extraPositional = {
      ...hashed,
      params: { storeId: { $plain: 's-a' } },
      positionals: { ref: { $plain: 'x' } },
    };
    expect(
      keyChangeTargetMismatch(extraPositional, 'vault rotate-key begin', { storeId: 's-a' })
    ).toEqual({ slot: 'ref', why: 'plain' });
  });

  it('the header value is base64url JSON of the step', async () => {
    const step = await keyChangeStep('vault rotate-key begin', { storeId: 's-a' }, KEY);
    const value = stepHeaderValue(step);
    expect(value).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(value, 'base64url').toString())).toEqual(step);
  });
});

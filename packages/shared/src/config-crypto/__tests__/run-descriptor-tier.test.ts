/** The level a sealed run names in clear: the account server asks for the passkey by it, and the executor checks it. */
import { describe, expect, it } from 'vitest';
import type { ContractCommand } from '../../cli-contract/types.js';
import {
  type DescribedCommand,
  decodeRunDescriptor,
  describeRun,
  encodeRunDescriptor,
  verifyRunDescriptor,
} from '../run-descriptor.js';

const tap = { grand: 'tap', fork: 'tap' } as const;
/** A copy made elsewhere: free on a copy, and money with `--provision`. */
const push = {
  severity: 'caution',
  positionals: [{ name: 'ref', kind: 'repo-ref' }],
  options: [{ long: 'provision' }] as ContractCommand['options'],
  repoArg: undefined,
  reversibility: {
    class: 'R',
    touches: 'source-only',
    needsRecoveryPoint: false,
    aiAccess: 'tool',
    permitKind: { grand: 'click', fork: 'none' },
    optionLevels: [
      { options: ['provision'], class: 'X', severity: 'destructive', permitKind: tap },
    ],
  },
} as unknown as DescribedCommand;

const run = (params: Record<string, unknown>, ref = 'shop:test') => ({
  pathKey: 'repo push',
  requestId: 'req-1',
  params,
  positionals: { ref },
});

const key = {
  configId: 'cfg-1',
  configKeyVersion: 1,
  key: crypto.getRandomValues(new Uint8Array(32)),
};

describe('the tier in the descriptor of a sealed run', () => {
  it('follows the repository and the options, which the server cannot read', async () => {
    const tierOf = async (params: Record<string, unknown>, ref?: string) =>
      (await describeRun(push, run(params, ref), key)).tier;
    expect(await tierOf({})).toBe('none');
    expect(await tierOf({}, 'shop')).toBe('click');
    expect(await tierOf({ provision: 'hetzner' })).toBe('tap');
  });

  it('a run that needs the passkey and names less is refused, also from a page that names nothing', async () => {
    const bought = run({ provision: 'hetzner' });
    const honest = await describeRun(push, bought, key);
    for (const tier of ['none', 'click'] as const) {
      await expect(verifyRunDescriptor({ ...honest, tier }, push, bought, key)).rejects.toThrow(
        /needs a passkey.*Reload the page/
      );
    }
    const { tier: named, ...before } = honest;
    expect(named).toBe('tap');
    const old = decodeRunDescriptor(encodeRunDescriptor(before as typeof honest));
    expect(old?.tier).toBe('none');
    await expect(verifyRunDescriptor(old, push, bought, key)).rejects.toThrow(/needs a passkey/);
    expect((await verifyRunDescriptor(honest, push, bought, key)).tier).toBe('tap');
  });

  it('control: a click that is not named refuses nothing, since a click is no proof', async () => {
    const original = run({}, 'shop');
    const honest = await describeRun(push, original, key);
    expect(honest.tier).toBe('click');
    const silent = { ...honest, tier: 'none' as const };
    expect((await verifyRunDescriptor(silent, push, original, key)).tier).toBe('click');
  });
});

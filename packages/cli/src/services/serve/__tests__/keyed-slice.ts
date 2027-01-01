/**
 * A sealed request's slice that carries only a step key (AP17): no leaf, so it opens no config, and the relay keys an
 * approval's or a form's command digest under the key it carries, as the browser that sealed the request did.
 */
import type { StepKey } from '@rediacc/shared/advisory';
import { type RunSlice, runSliceStepKey } from '@rediacc/shared/config-crypto';

export const RELAY_STEP_KEY: StepKey = {
  key: new Uint8Array(32).fill(8),
  configId: 'cfg-relay',
  configKeyVersion: 1,
};

export function keyedSlice(stepKey: StepKey = RELAY_STEP_KEY): RunSlice {
  return {
    v: 1,
    slice: {
      v: 1,
      storeId: 'store-relay',
      configId: stepKey.configId,
      teamId: null,
      configKeyVersion: stepKey.configKeyVersion,
      leaves: [],
    },
    baseVersion: 1,
    policy: [],
    expiresAt: Date.now() + 10 * 60_000,
    stepKey: runSliceStepKey(stepKey),
  };
}

import { describe, expect, it } from 'vitest';
import { isRenetFunctionUnknown, renetOlderThanCliMessage } from '../job-client.js';
import { buildRenetExitError } from '../renet-output.js';

const REFUSAL = 'Error: unknown function: datastore_resize_named (no command builder registered)';

describe('a machine whose renet does not have the function', () => {
  it('is named as the older one, not quoted', () => {
    expect(buildRenetExitError(1, REFUSAL, '', 'm1')).toBe(renetOlderThanCliMessage('m1'));
  });

  it('is not seen in other text', () => {
    expect(isRenetFunctionUnknown('unknown function: x in the app log')).toBe(false);
  });
});

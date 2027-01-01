/** A served run holds a part of the config, and `--take-network-back` writes an entry by what the archive does not hold: it is for a person at a terminal. */

import { afterEach, expect, it, vi } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../services/core/request-context.js';
import { takeBackParams } from '../repo-up-take-back.js';

const execute = vi.fn();
const isTTY = process.stdin.isTTY;
afterEach(() => {
  process.stdin.isTTY = isTTY;
});

it('is refused in a served run before a machine is asked, whoever is there', async () => {
  process.stdin.isTTY = true;
  for (const agent of [true, false]) {
    const context = {
      ...{ output: createOutputState(), stdout: [], stderr: [], agent },
      config: createRequestConfigScope({ resources: {} } as never),
      executor: { execute },
    };
    await expect(
      runInRequestContext(context, () => takeBackParams('shop', 'm1', 'shop:old'))
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', forPerson: true });
  }
  expect(execute).not.toHaveBeenCalled();
});

/** What a run that ended well shows as a warning: the lines the engine logs as one, and no answer that has such a line in a string. */

import { beforeEach, expect, it, vi } from 'vitest';

const warn = vi.hoisted(() => vi.fn());
vi.mock('../../core/output.js', async (original) => ({
  ...(await original<typeof import('../../core/output.js')>()),
  outputService: { warn, info: vi.fn() },
}));

import { renetFailureReason, surfaceRenetWarnings } from '../renet-output.js';

const OPTIONS = { functionName: 'x', machineName: 'm1' };

beforeEach(() => warn.mockClear());

it('says a warning of the engine, relayed or not', () => {
  const lines = ['time="t" level=warning msg="one"', '[x] time="t" level=warning msg="two"'];
  surfaceRenetWarnings(0, lines.join('\n'), OPTIONS);
  expect(warn.mock.calls).toEqual([['one'], ['two']]);
});

it('takes no answer for a warning', () => {
  const error = 'time="t" level=warning msg="of the app"';
  surfaceRenetWarnings(0, `[x] ${JSON.stringify({ error })}`, OPTIONS);
  expect(warn).not.toHaveBeenCalled();
});

it('gives no log line as the reason of a failed run, with or without a time', () => {
  const lines = ['the disk is full', 'time="t" level=info msg="one"', 'level=error msg="two"'];
  expect(renetFailureReason(lines.join('\n'))).toBe('the disk is full');
});

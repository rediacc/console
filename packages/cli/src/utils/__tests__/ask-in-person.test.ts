/** `--yes` cannot know whether the VMs of a cluster are on another computer (finding #dc29a962). */

import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ asked: 0 }));
vi.mock('inquirer', () => ({
  createPromptModule: () => () => {
    h.asked += 1;
    return Promise.resolve({ answer: false });
  },
}));

import { createOutputState, runInRequestContext } from '../../services/core/request-context.js';
import { askConfirm, askInPerson } from '../prompt.js';

const tty = process.stdin.isTTY;
const yes = process.env.REDIACC_YES;
const onTerminal = (value: boolean): void => {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
};

afterEach(() => {
  Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
  if (yes === undefined) delete process.env.REDIACC_YES;
  else process.env.REDIACC_YES = yes;
  h.asked = 0;
});

describe('askInPerson', () => {
  it('asks although --yes is given, where askConfirm does not', async () => {
    onTerminal(true);
    process.env.REDIACC_YES = '1';
    await expect(askConfirm('go on?')).resolves.toBe(true);
    expect(h.asked).toBe(0);
    await expect(askInPerson('on this computer?')).resolves.toBe(false);
    expect(h.asked).toBe(1);
  });

  it('refuses without a terminal, and in a served request', async () => {
    onTerminal(false);
    process.env.REDIACC_YES = '1';
    await expect(askInPerson('here?')).rejects.toThrow(/needs a person.*here\?/);
    onTerminal(true);
    const context = { output: createOutputState(), stdout: [], stderr: [], confirmed: true };
    await expect(runInRequestContext(context, () => askInPerson('here?'))).rejects.toThrow(
      /needs a person/
    );
    expect(h.asked).toBe(0);
  });
});

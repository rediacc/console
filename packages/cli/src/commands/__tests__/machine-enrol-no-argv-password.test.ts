/**
 * `machine enrol` never takes the first-contact password on argv (it would show in shell history and
 * process listings): only --password-env or a hidden prompt supply it.
 */

import { Command } from 'commander';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askPassword } from '../../utils/prompt.js';
import { passwordFrom, registerEnrolCommand } from '../machine/enrol.js';

vi.mock('../../utils/prompt.js', () => ({ askPassword: vi.fn() }));

function enrolOptionFlags(): string[] {
  const machine = new Command('machine');
  registerEnrolCommand(machine);
  const enrol = machine.commands.find((c) => c.name() === 'enrol');
  return (enrol?.options ?? []).map((o) => o.long ?? '');
}

describe('machine enrol password intake', () => {
  it('declares --password-env and no argv password option', () => {
    const flags = enrolOptionFlags();
    expect(flags).toContain('--password-env');
    expect(flags).not.toContain('--password');
  });
});

describe('machine enrol passwordFrom', () => {
  const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  const setTty = (value: boolean | undefined) =>
    Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });

  afterEach(() => {
    delete process.env.ENROL_TEST_PW;
    vi.mocked(askPassword).mockReset();
    if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  });

  it('reads the variable named by --password-env without prompting', async () => {
    process.env.ENROL_TEST_PW = 'from-env';
    expect(await passwordFrom({ passwordEnv: 'ENROL_TEST_PW' })).toBe('from-env');
    expect(askPassword).not.toHaveBeenCalled();
  });

  it('yields nothing for an unset variable', async () => {
    expect(await passwordFrom({ passwordEnv: 'ENROL_TEST_PW' })).toBeUndefined();
  });

  it('prompts on a terminal when no variable is named', async () => {
    setTty(true);
    vi.mocked(askPassword).mockResolvedValue('typed');
    expect(await passwordFrom({})).toBe('typed');
    expect(askPassword).toHaveBeenCalledTimes(1);
  });

  it('does not prompt without a terminal', async () => {
    setTty(false);
    expect(await passwordFrom({})).toBeUndefined();
    expect(askPassword).not.toHaveBeenCalled();
  });
});

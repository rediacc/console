/**
 * `machine enrol` never takes the first-contact password on argv (it would show in shell history and
 * process listings): only --password-env or a hidden prompt supply it.
 */

import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { registerEnrolCommand } from '../machine/enrol.js';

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

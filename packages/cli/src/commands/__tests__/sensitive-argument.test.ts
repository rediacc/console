import { Argument, Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { isSensitiveArgument, sensitiveArgument } from '../sensitive-argument.js';
import { registerPlanCommands } from '../subscription.js';

describe('sensitiveArgument', () => {
  it('marks the argument it builds as sensitive', () => {
    expect(isSensitiveArgument(sensitiveArgument('<code>', 'code'))).toBe(true);
  });

  it('leaves a plain Argument with a sensitive-looking name unmarked (control)', () => {
    expect(isSensitiveArgument(new Argument('<token>', 'token'))).toBe(false);
  });

  it('declares the code of `plan redeem` sensitive and the guid of `plan retire` not', () => {
    const program = new Command();
    registerPlanCommands(program);
    const plan = program.commands.find((c) => c.name() === 'plan');
    const sub = (name: string) => plan?.commands.find((c) => c.name() === name);
    const code = sub('redeem')?.registeredArguments[0];
    const guid = sub('retire')?.registeredArguments[0];
    expect(code?.name()).toBe('code');
    expect(code && isSensitiveArgument(code)).toBe(true);
    expect(guid?.name()).toBe('guid');
    expect(guid && isSensitiveArgument(guid)).toBe(false);
  });
});

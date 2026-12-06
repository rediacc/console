/**
 * A command's telemetry span carries no value the contract marks sensitive: the span's own anonymizer
 * reads key names only, so `config field set --new` and `plan redeem <code>` are masked by contract
 * before the span sees them.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { anonymizeArgs, anonymizeObject } from '@rediacc/shared/telemetry';
import { describe, expect, it } from 'vitest';
import { telemetryArgs, telemetryOptions } from '../command-span-inputs.js';

const CANARY = 'S3NTINEL-span-value';

describe('the telemetry span inputs', () => {
  it('the name-only anonymizer alone lets a contract-sensitive option through (the gap this closes)', () => {
    expect(getCommand('config field set')?.options.find((o) => o.long === 'new')?.sensitive).toBe(
      true
    );
    expect(JSON.stringify(anonymizeObject({ new: CANARY }))).toContain(CANARY);
  });

  it('masks a contract-sensitive option whose name sounds harmless', () => {
    const out = telemetryOptions('config field set', {
      pointer: '/credentials/ssh/privateKey',
      new: CANARY,
      current: CANARY,
    });
    expect(out).toEqual({ pointer: '/credentials/ssh/privateKey', new: MASKED, current: MASKED });
    expect(JSON.stringify(anonymizeObject(out))).not.toContain(CANARY);
  });

  it('masks a sensitive option under its camelCase key as Commander parses it', () => {
    const entry = getCommand('machine infra set');
    expect(entry?.options.find((o) => o.long === 'cf-dns-token')?.sensitive).toBe(true);
    const out = telemetryOptions('machine infra set', { cfDnsToken: CANARY, baseDomain: 'a.test' });
    expect(out).toEqual({ cfDnsToken: MASKED, baseDomain: 'a.test' });
  });

  it('masks a contract-sensitive positional', () => {
    expect(getCommand('plan redeem')?.positionals[0]?.sensitive).toBe(true);
    expect(JSON.stringify(anonymizeArgs([CANARY]))).toContain(CANARY);
    expect(telemetryArgs('plan redeem', [CANARY])).toEqual([MASKED]);
  });

  it('leaves the inputs of a command with no sensitive field, and of an unknown command, as given', () => {
    expect(telemetryOptions('repo list', { output: 'json' })).toEqual({ output: 'json' });
    expect(telemetryArgs('repo up', ['shop'])).toEqual(['shop']);
    expect(telemetryOptions('no such command', { new: 'x' })).toEqual({ new: 'x' });
  });
});

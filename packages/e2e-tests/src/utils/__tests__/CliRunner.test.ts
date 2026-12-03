import { afterEach, describe, expect, it } from 'vitest';
import { CliRunner } from '../CliRunner';

const envOf = (runner: CliRunner): NodeJS.ProcessEnv =>
  (runner as unknown as { env: NodeJS.ProcessEnv }).env;

describe('CliRunner environment', () => {
  const saved = process.env.REDIACC_NO_PROVISION;
  afterEach(() => {
    if (saved === undefined) delete process.env.REDIACC_NO_PROVISION;
    else process.env.REDIACC_NO_PROVISION = saved;
  });

  it("carries REDIACC_NO_PROVISION '0' so a development build converges the machine renet", () => {
    process.env.REDIACC_NO_PROVISION = '1';
    expect(envOf(CliRunner.create()).REDIACC_NO_PROVISION).toBe('0');
  });

  it('lets options.env override REDIACC_NO_PROVISION (control)', () => {
    expect(
      envOf(CliRunner.create({ env: { REDIACC_NO_PROVISION: '1' } })).REDIACC_NO_PROVISION
    ).toBe('1');
  });
});

describe('CliRunner.runWithInput', () => {
  const savedBin = process.env.E2E_CLI_BIN;
  afterEach(() => {
    if (savedBin === undefined) delete process.env.E2E_CLI_BIN;
    else process.env.E2E_CLI_BIN = savedBin;
  });

  it('resolves with the exit code when the child exits without reading its stdin (EPIPE)', async () => {
    process.env.E2E_CLI_BIN = '/bin/false';
    const result = await CliRunner.create().runWithInput(['term'], 'k'.repeat(8 * 1024 * 1024));
    expect(result.code).toBe(1);
  });

  it('control: hands the input to a child that reads it', async () => {
    process.env.E2E_CLI_BIN = '/bin/cat';
    const result = await CliRunner.create().runWithInput([], 'key-material');
    expect(result.code).toBe(1); // cat rejects the --config argument it is handed
    expect(result.stderr).toContain('--config');
  });
});

/** The commands of the switch are never measured, and a switched-off device fetches nothing for any other command. */
import { rmSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fetchCreds = vi.hoisted(() => vi.fn(() => Promise.resolve(null)));
vi.mock('../services/telemetry/otlp-credentials.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  fetchCommandOtlpCredentials: fetchCreds,
}));

import { createCli } from '../cli.js';
import {
  isTelemetryDisabled,
  telemetrySwitchPath,
  writeTelemetryAnswer,
} from '../services/telemetry/telemetry-switch.js';

beforeEach(() => {
  vi.stubEnv('CI', '');
  vi.stubEnv('REDIACC_TELEMETRY_DISABLED', '');
  fetchCreds.mockClear();
  writeTelemetryAnswer('on');
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(console, 'log').mockReturnValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(telemetrySwitchPath(), { force: true });
});

const run = (...argv: string[]) => createCli().parseAsync(['node', 'rdc', ...argv]);

it('control: another command asks for the credentials after a yes', async () => {
  await run('completion', 'bash');
  expect(fetchCreds).toHaveBeenCalledTimes(1);
});

it.each(['off', 'status'])('`rdc telemetry %s` asks for none', async (verb) => {
  await run('telemetry', verb);
  expect(fetchCreds).not.toHaveBeenCalled();
});

it.each(['no', 'no answer'])('no command asks for them after %s', async (answer) => {
  if (answer === 'no') writeTelemetryAnswer('off');
  else rmSync(telemetrySwitchPath());
  await run('completion', 'bash');
  expect(fetchCreds).not.toHaveBeenCalled();
});

it('works on this device although a proxy is set for every command', async () => {
  vi.stubEnv('REDIACC_PROXY_URL', 'https://executor.test');
  await run('telemetry', 'off');
  expect(isTelemetryDisabled()).toBe(true);
});

/** No span attribute, span status or log record of the service carries typed text, a secret or an address. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentRequestTelemetry, runWithRequestTelemetry } from '../request-telemetry.js';
import { telemetryService } from '../telemetry.js';
import { writeTelemetryAnswer } from '../telemetry-switch.js';

const TYPED = 'S3NTINEL-typed';
const FOREIGN = 'rdt_0123456789abcdef0123';
let sent: unknown[];

beforeEach(() => {
  writeTelemetryAnswer('on');
  sent = [];
  const record = (...args: unknown[]) => sent.push(args);
  Object.assign(telemetryService, {
    isEnabled: true,
    tracer: { startSpan: () => ({ setAttributes: record, setStatus: record, end: () => {} }) },
    logger: { emit: record },
  });
});

const inputs = () => ({
  args: ['shop', 'mysql', TYPED],
  options: { user: TYPED },
  globals: { config: 'S3NTINEL-config' },
});
const payload = () => JSON.stringify(sent);
const failure = () =>
  new Error(
    `mysql ${TYPED} failed for S3NTINEL-config, token ${FOREIGN}, ask a.person@example.com`
  );

function expectClean(): void {
  expect(payload()).toContain('failed');
  expect(payload()).not.toMatch(/S3NTINEL|rdt_|a\.person/);
}

describe('what the telemetry service sends', () => {
  it('a failed command: arguments, options and the error', () => {
    telemetryService.startCommand('repo exec', { inputs });
    telemetryService.endCommand('repo exec', { success: false, error: failure().message });
    expectClean();
    expect(payload()).toContain('cli.options');
  });

  it('a tracked error: message, stack, context, status and log line', () => {
    telemetryService.startCommand('repo exec', { inputs });
    telemetryService.trackError(failure(), { detail: failure().message });
    expectClean();
    expect(payload()).toContain('error.stack');
    telemetryService.endCommand('repo exec', { success: false });
  });

  it('a tracked error after the command ended', () => {
    telemetryService.startCommand('repo exec', { inputs });
    telemetryService.endCommand('repo exec', { success: true });
    telemetryService.trackError(failure());
    expectClean();
  });

  it('an event with an error text', () => {
    telemetryService.startCommand('repo exec', { inputs });
    telemetryService.trackEvent('update.apply.failed', { error: failure().message });
    expectClean();
    telemetryService.endCommand('repo exec', { success: true });
  });

  it('names nobody: only the organization of the request, and no name of the config in an error', () => {
    const count = vi.fn();
    Object.assign(telemetryService, { commandCounter: { add: count } });
    const run = (statistics: boolean, spanKey: string) =>
      runWithRequestTelemetry({ orgId: 'org-1', servers: true, statistics }, () => {
        telemetryService.startCommand('repo status', {
          spanKey,
          inputs: () => ({ args: [], options: {}, names: ['web-01', 'shop'] }),
        });
        telemetryService.endCommand(
          'repo status',
          { success: false, error: 'shop on web-01 is down', duration: 5 },
          spanKey
        );
      });
    run(true, 'a');
    expect(payload()).toContain('org-1');
    expect(payload()).toContain('is down');
    expect(payload()).not.toMatch(/web-01|shop|user\.id|email|team|subscription|session/);
    // The statistics carry no ID, and only while the owner allows them.
    expect(count).toHaveBeenCalledWith(1, { 'cli.command': 'repo status', 'cli.success': false });
    run(false, 'b');
    expect(count).toHaveBeenCalledTimes(1);
    Object.assign(telemetryService, { commandCounter: null });
  });

  it('an error inside a request, with a value that was filled in after the span opened', () => {
    const live = { args: ['token-in-place'], options: {} };
    runWithRequestTelemetry(undefined, () => {
      telemetryService.startCommand('repo exec', { inputs: () => live, spanKey: 'r1' });
      const scope = currentRequestTelemetry();
      if (scope) scope.open = { commandName: 'repo exec', spanKey: 'r1' };
      live.args = [TYPED];
      telemetryService.trackError(new Error(`${TYPED} failed`));
      telemetryService.endCommand('repo exec', { success: false, error: `${TYPED} failed` }, 'r1');
    });
    expectClean();
  });
});

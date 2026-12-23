/** No span attribute, span status or log record of the service carries typed text, a secret or an address. */

import { beforeEach, describe, expect, it } from 'vitest';
import { currentRequestTelemetry, runWithRequestTelemetry } from '../request-telemetry.js';
import { telemetryService } from '../telemetry.js';

const TYPED = 'S3NTINEL-typed';
const FOREIGN = 'rdt_0123456789abcdef0123';
let sent: unknown[];

beforeEach(() => {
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

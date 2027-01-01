/**
 * The warnings-only verdict of a run (worklist 3b7bc3fd): decided from the printed envelope's
 * structured fields, never from the command's name.
 */
import { describe, expect, it } from 'vitest';
import {
  isPartLeftEnvelope,
  isProblemsEnvelope,
  isWarningsEnvelope,
  isWarningsOnlyRun,
} from '../run-outcome.js';

function envelope(overrides: Record<string, unknown> = {}, data: Record<string, unknown> = {}) {
  return {
    success: false,
    command: 'machine health',
    data: {
      healthy: false,
      exitCode: 1,
      message: 'System has warnings',
      findings: [{ code: 'backup.schedule.behind', severity: 'warning', subject: 'web' }],
      ...data,
    },
    errors: [{ code: 'GENERAL_ERROR', message: 'machine health failed', exitCode: 1 }],
    warnings: [],
    ...overrides,
  };
}

describe('isWarningsEnvelope', () => {
  it('takes a result whose only findings are warnings', () => {
    expect(isWarningsEnvelope(envelope())).toBe(true);
  });

  it('takes informational notes beside a warning', () => {
    const findings = [
      { severity: 'info', code: 'a' },
      { severity: 'warning', code: 'b' },
    ];
    expect(isWarningsEnvelope(envelope({}, { findings }))).toBe(true);
  });

  it('refuses a finding of error severity', () => {
    const findings = [
      { severity: 'warning', code: 'a' },
      { severity: 'error', code: 'b' },
    ];
    expect(isWarningsEnvelope(envelope({}, { findings }))).toBe(false);
  });

  it('refuses a result with no findings, or informational ones only', () => {
    expect(isWarningsEnvelope(envelope({}, { findings: [] }))).toBe(false);
    expect(isWarningsEnvelope(envelope({}, { findings: [{ severity: 'info' }] }))).toBe(false);
    expect(isWarningsEnvelope(envelope({}, { findings: undefined }))).toBe(false);
  });

  it('refuses an error with another exit code, a success, or a healthy body', () => {
    expect(
      isWarningsEnvelope(envelope({ errors: [{ code: 'SSH', message: 'x', exitCode: 2 }] }))
    ).toBe(false);
    expect(isWarningsEnvelope(envelope({ success: true }))).toBe(false);
    expect(isWarningsEnvelope(envelope({}, { healthy: true }))).toBe(false);
    expect(isWarningsEnvelope(envelope({}, { exitCode: 2 }))).toBe(false);
  });
});

describe('a run that did its work and left something', () => {
  const left = (code: string) =>
    envelope(
      { errors: [{ code, message: '"shop" is back', exitCode: 17 }] },
      { findings: undefined }
    );

  it('is no failure', () => {
    expect(isPartLeftEnvelope(left('PART_LEFT'))).toBe(true);
    expect(isWarningsOnlyRun(JSON.stringify(left('PART_LEFT')), 17)).toBe(true);
  });

  it('control: the same number from the engine, no answer, and another exit code are failures', () => {
    expect(isWarningsOnlyRun(JSON.stringify(left('LOCAL_EXECUTION_FAILED')), 17)).toBe(false);
    expect(isWarningsOnlyRun(JSON.stringify(envelope({ errors: [] })), 17)).toBe(false);
    expect(isWarningsOnlyRun('the number is taken', 17)).toBe(false);
    expect(isWarningsOnlyRun(JSON.stringify(left('PART_LEFT')), 1)).toBe(false);
  });
});

describe('a check that found problems', () => {
  const found = (...codes: string[]) =>
    envelope(
      { errors: codes.map((code) => ({ code, message: 'x', exitCode: 2 })) },
      { findings: [{ severity: 'critical' }] }
    );

  it.each([1, 2, 5])('has finished, with exit code %i', (exitCode) => {
    expect(isProblemsEnvelope(found('PROBLEMS_FOUND'))).toBe(true);
    expect(isWarningsOnlyRun(JSON.stringify(found('PROBLEMS_FOUND')), exitCode)).toBe(true);
  });

  it('has finished too when it lists nothing', () => {
    const none = { ...found('PROBLEMS_FOUND'), data: [] };
    expect(isWarningsOnlyRun(JSON.stringify(none), 1)).toBe(true);
  });

  it.each([['NOT_CHECKED'], ['REPAIR_FAILED'], ['PROBLEMS_FOUND', 'NOT_CHECKED']])(
    'control: %s is a failure',
    (...codes) => {
      expect(isWarningsOnlyRun(JSON.stringify(found(...codes)), 2)).toBe(false);
    }
  );
});

describe('isWarningsOnlyRun', () => {
  it('reads the printed envelope of an exit-1 run', () => {
    expect(isWarningsOnlyRun(JSON.stringify(envelope(), null, 2), 1)).toBe(true);
  });

  it('refuses any other exit code, text output and an empty print', () => {
    const printed = JSON.stringify(envelope());
    expect(isWarningsOnlyRun(printed, 2)).toBe(false);
    expect(isWarningsOnlyRun(printed, 0)).toBe(false);
    expect(isWarningsOnlyRun('System has warnings', 1)).toBe(false);
    expect(isWarningsOnlyRun('', 1)).toBe(false);
    expect(isWarningsOnlyRun(undefined, 1)).toBe(false);
  });
});

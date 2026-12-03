/**
 * The terminal lines of the run event contract's progress and retry events
 * (agent/plans/PLAN-run-animations.md RA8): labels from the step table, real counts only.
 */

import { describe, expect, it } from 'vitest';
import { formatStepProgressLine, formatStepRetryLine } from '../timeline.js';

describe('formatStepProgressLine', () => {
  it('names the step, the bytes done of the total and the rate', () => {
    expect(
      formatStepProgressLine({
        name: 'transfer',
        bytes_done: 1_572_864,
        bytes_total: 3_145_728,
        rate_bps: 1024,
      })
    ).toBe('Transferring: 1.5 MiB of 3.0 MiB, 1.0 KiB/s');
  });

  it('shows items when that is all the event carries', () => {
    expect(formatStepProgressLine({ name: 'verify', items_done: 3, items_total: 9 })).toBe(
      'Verifying integrity: 3 of 9 items'
    );
  });

  it('control: an event with no counts invents none', () => {
    expect(formatStepProgressLine({ name: 'transfer' })).toBe('Transferring...');
  });
});

describe('formatStepRetryLine', () => {
  it('names the attempt now starting and the reason', () => {
    expect(
      formatStepRetryLine({ name: 'transfer', attempt: 2, max_attempts: 3, reason: 'timeout' })
    ).toBe('Transferring: attempt 2 of 3 (timeout)');
  });

  it('control: an event with no attempt reads as retrying', () => {
    expect(formatStepRetryLine({ name: 'transfer' })).toBe('Transferring: retrying');
  });
});

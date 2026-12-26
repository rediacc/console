/**
 * The stored step shape of a run index row (agent/plans/PLAN-console-run-timings.md RT1):
 * `boundRunSteps` folds raw renet step reports into it, and `RunStepsSchema` holds the bounds the
 * account route enforces.
 */
import { describe, expect, it } from 'vitest';
import {
  boundRunSteps,
  MAX_RUN_STEP_NAME_CHARS,
  MAX_RUN_STEP_OFFSET_MS,
  MAX_RUN_STEPS,
  RunStepSchema,
  RunStepsSchema,
} from '../wire.js';

describe('boundRunSteps', () => {
  it('keeps run order and maps duration_ms to durationMs', () => {
    expect(
      boundRunSteps([
        { name: 'mount', duration_ms: 120 },
        { name: 'compose up', duration_ms: 3400 },
      ])
    ).toEqual([
      { name: 'mount', durationMs: 120 },
      { name: 'compose up', durationMs: 3400 },
    ]);
  });

  it('cuts a long name to the bound', () => {
    const [step] = boundRunSteps([{ name: 'x'.repeat(200), duration_ms: 1 }]);
    expect(step?.name).toHaveLength(MAX_RUN_STEP_NAME_CHARS);
    expect(RunStepSchema.safeParse(step).success).toBe(true);
  });

  it('merges two long names that share their first characters into one step, the later duration winning', () => {
    const prefix = 'p'.repeat(MAX_RUN_STEP_NAME_CHARS);
    const steps = boundRunSteps([
      { name: `${prefix}-alpha`, duration_ms: 10 },
      { name: 'other', duration_ms: 3 },
      { name: `${prefix}-beta`, duration_ms: 99 },
    ]);
    expect(steps).toEqual([
      { name: prefix, durationMs: 99 },
      { name: 'other', durationMs: 3 },
    ]);
  });

  it('keeps first-report (finish) order, not start order, for overlapping steps', () => {
    const steps = boundRunSteps([
      { name: 'inner', duration_ms: 5, start_offset_ms: 20 },
      { name: 'outer', duration_ms: 50, start_offset_ms: 0 },
    ]);
    expect(steps.map((s) => s.name)).toEqual(['inner', 'outer']);
    expect(steps.map((s) => s.startedAtMs)).toEqual([20, 0]);
  });

  it(`keeps at most ${MAX_RUN_STEPS} steps`, () => {
    const many = Array.from({ length: MAX_RUN_STEPS + 10 }, (_, i) => ({
      name: `step-${i}`,
      duration_ms: i,
    }));
    const steps = boundRunSteps(many);
    expect(steps).toHaveLength(MAX_RUN_STEPS);
    expect(steps.at(-1)?.name).toBe(`step-${MAX_RUN_STEPS - 1}`);
    expect(RunStepsSchema.safeParse(steps).success).toBe(true);
  });

  it('a repeated name keeps its first position and takes the latest duration', () => {
    expect(
      boundRunSteps([
        { name: 'a', duration_ms: 1 },
        { name: 'b', duration_ms: 2 },
        { name: 'a', duration_ms: 9 },
      ])
    ).toEqual([
      { name: 'a', durationMs: 9 },
      { name: 'b', durationMs: 2 },
    ]);
  });

  it('turns a detail into the flag and drops its text', () => {
    const steps = boundRunSteps([{ name: 'mount', duration_ms: 5, detail: '/mnt/secret/path' }]);
    expect(steps).toEqual([{ name: 'mount', durationMs: 5, detail: true }]);
    expect(JSON.stringify(steps)).not.toContain('/mnt/secret/path');
  });

  it('skips a report without a name or a finite duration', () => {
    expect(
      boundRunSteps([
        { duration_ms: 1 },
        { name: '  ', duration_ms: 1 },
        { name: 'open' },
        { name: 'nan', duration_ms: Number.NaN },
      ])
    ).toEqual([]);
  });
});

describe('RunStepsSchema', () => {
  it('refuses a list past the bound, a name past the bound and an unknown key', () => {
    const one = { name: 'a', durationMs: 1 };
    expect(RunStepsSchema.safeParse(Array(MAX_RUN_STEPS).fill(one)).success).toBe(true);
    expect(RunStepsSchema.safeParse(Array(MAX_RUN_STEPS + 1).fill(one)).success).toBe(false);
    expect(
      RunStepSchema.safeParse({ name: 'x'.repeat(MAX_RUN_STEP_NAME_CHARS + 1), durationMs: 1 })
        .success
    ).toBe(false);
    expect(RunStepSchema.safeParse({ ...one, detail: 'text' }).success).toBe(false);
    expect(RunStepSchema.safeParse({ ...one, output: 'x' }).success).toBe(false);
  });
});

describe('step start and place (operator report 2026-12-01)', () => {
  it('a repeated step takes the latest start with the latest duration, and keeps the earlier start when the latest has none (review 63505430.4)', () => {
    expect(
      boundRunSteps([
        { name: 'a', duration_ms: 5, start_offset_ms: 10, place: 'network' },
        { name: 'a', duration_ms: 7, start_offset_ms: 40, place: 'machine' },
      ])
    ).toEqual([{ name: 'a', durationMs: 7, startedAtMs: 40, place: 'machine' }]);
  });

  it('keeps a start offset and a place, the earlier start of a repeated step without its own, and refuses a bad one', () => {
    expect(
      boundRunSteps([
        { name: 'a', duration_ms: 5, start_offset_ms: 10, place: 'network' },
        { name: 'a', duration_ms: 7 },
        { name: 'b', duration_ms: 1, start_offset_ms: -4, place: 'nowhere' as never },
      ])
    ).toEqual([
      { name: 'a', durationMs: 7, startedAtMs: 10, place: 'network' },
      { name: 'b', durationMs: 1 },
    ]);
  });

  it('admits a stored start and place, and refuses an offset past the bound or an unknown place', () => {
    const one = { name: 'a', durationMs: 1 };
    expect(RunStepSchema.safeParse({ ...one, startedAtMs: 0, place: 'machine' }).success).toBe(
      true
    );
    expect(
      RunStepSchema.safeParse({ ...one, startedAtMs: MAX_RUN_STEP_OFFSET_MS + 1 }).success
    ).toBe(false);
    expect(RunStepSchema.safeParse({ ...one, place: 'browser' }).success).toBe(false);
  });
});

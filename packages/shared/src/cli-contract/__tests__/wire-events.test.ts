/**
 * The run event vocabulary of agent/plans/PLAN-run-animations.md D3 and the run index bounds of D4
 * (RA6): the new event types parse, an existing event parses unchanged, an unknown `run_data` key is
 * stripped by the allowlist, a sensitive one is masked, the event schema refuses a `left_behind`
 * past 16 items, and the run index row schemas cut over-cap input instead of refusing it.
 */
import { describe, expect, it } from 'vitest';
import { MASKED } from '../mask.js';
import {
  allowRunData,
  boundRunSteps,
  MAX_LEFT_BEHIND_ITEMS,
  MAX_RUN_DATA_KEYS,
  MAX_RUN_DATA_VALUE_CHARS,
  MAX_RUN_ERROR_CODE_CHARS,
  MAX_RUN_STEP_RETRIES,
  RunDataSchema,
  RunLeftBehindSchema,
  RunStepSchema,
  StreamLineSchema,
  type WireEvent,
  WireEventSchema,
} from '../wire.js';

const item = (n: number) => ({ machine: 'hostinger', object: `repo-${n}`, state: 'left' });

describe('WireEventSchema: the existing types', () => {
  it('parses the events an older producer sends, unchanged', () => {
    const events = [
      { type: 'log', msg: 'hello', level: 'info' },
      { type: 'step_start', name: 'mount', ts: '2026-12-03T10:00:00Z' },
      { type: 'step_done', name: 'mount', duration_ms: 120, detail: 'failed' },
      { type: 'output', data: { a: 1 } },
      { type: 'result', data: { success: true } },
      { type: 'step_done', name: 'cow sync', duration_ms: 3, started_at_ms: 1, place: 'machine' },
    ];
    for (const event of events) {
      const parsed = WireEventSchema.safeParse(event);
      expect(parsed.success, JSON.stringify(event)).toBe(true);
      expect(parsed.data).toEqual(event);
    }
  });

  it('still refuses an unknown type', () => {
    expect(WireEventSchema.safeParse({ type: 'step.started', name: 'x' }).success).toBe(false);
  });
});

describe('WireEventSchema: the D3 additions', () => {
  it('accepts parent, error_code and resumable on step events, and an executor seq', () => {
    const failed = {
      type: 'step_done',
      name: 'transfer',
      duration_ms: 10,
      detail: 'failed',
      parent: 'push',
      error_code: 'RSYNC_EXIT_23',
      resumable: true,
      seq: 7,
    };
    expect(WireEventSchema.parse(failed)).toEqual(failed);
    expect(WireEventSchema.safeParse({ type: 'step_start', name: 'a', parent: 'b' }).success).toBe(
      true
    );
  });

  it('refuses an error_code past its bound and a negative or fractional seq', () => {
    const code = 'E'.repeat(MAX_RUN_ERROR_CODE_CHARS + 1);
    expect(
      WireEventSchema.safeParse({ type: 'step_done', name: 'a', error_code: code }).success
    ).toBe(false);
    expect(WireEventSchema.safeParse({ type: 'log', seq: -1 }).success).toBe(false);
    expect(WireEventSchema.safeParse({ type: 'log', seq: 1.5 }).success).toBe(false);
  });

  it('parses step_progress, and refuses one without its step', () => {
    const progress = {
      type: 'step_progress',
      name: 'transfer',
      bytes_done: 1024,
      bytes_total: 4096,
      items_done: 1,
      items_total: 4,
      rate_bps: 512,
    };
    expect(WireEventSchema.parse(progress)).toEqual(progress);
    expect(WireEventSchema.safeParse({ type: 'step_progress', bytes_done: 1 }).success).toBe(false);
    expect(
      WireEventSchema.safeParse({ type: 'step_progress', name: 'x', bytes_done: -1 }).success
    ).toBe(false);
  });

  it('parses step_retry, and refuses one without an attempt', () => {
    const retry = {
      type: 'step_retry',
      name: 'transfer',
      attempt: 2,
      max_attempts: 3,
      reason: 'connection reset',
    };
    expect(WireEventSchema.parse(retry)).toEqual(retry);
    expect(WireEventSchema.safeParse({ type: 'step_retry', name: 'transfer' }).success).toBe(false);
    expect(
      WireEventSchema.safeParse({ type: 'step_retry', name: 'transfer', attempt: 0 }).success
    ).toBe(false);
  });

  it('parses run_data, and refuses one without a key', () => {
    const data = { type: 'run_data', key: 'networkId', value: 2816 };
    expect(WireEventSchema.parse(data)).toEqual(data);
    expect(WireEventSchema.safeParse({ type: 'run_data', value: 1 }).success).toBe(false);
    expect(
      WireEventSchema.safeParse({ type: 'run_data', key: 'networkId', value: { a: 1 } }).success
    ).toBe(false);
  });

  it('parses left_behind with checked, items and cleanup', () => {
    const left = {
      type: 'left_behind',
      checked: true,
      items: [{ machine: 'hostinger', object: 'mail:falcon', size: 1024, state: 'left' }],
      cleanup: 'rdc repo delete mail:falcon',
    };
    expect(WireEventSchema.parse(left)).toEqual(left);
    expect(WireEventSchema.safeParse({ type: 'left_behind', items: [] }).success).toBe(false);
  });

  it('holds the left_behind cap at 16 items', () => {
    const at = Array.from({ length: MAX_LEFT_BEHIND_ITEMS }, (_, n) => item(n));
    expect(MAX_LEFT_BEHIND_ITEMS).toBe(16);
    expect(
      WireEventSchema.safeParse({ type: 'left_behind', checked: true, items: at }).success
    ).toBe(true);
  });

  it('control: refuses a 17-item left_behind', () => {
    const over = Array.from({ length: MAX_LEFT_BEHIND_ITEMS + 1 }, (_, n) => item(n));
    expect(
      WireEventSchema.safeParse({ type: 'left_behind', checked: true, items: over }).success
    ).toBe(false);
  });

  it('parses run_planned, and refuses one without steps', () => {
    const planned = { type: 'run_planned', steps: ['mount', 'cow sync', 'compose up'] };
    expect(WireEventSchema.parse(planned)).toEqual(planned);
    expect(WireEventSchema.safeParse({ type: 'run_planned' }).success).toBe(false);
  });

  it('parses run_cancellable', () => {
    const cancellable = { type: 'run_cancellable', cancellable: true, job_id: 'j1-abc' };
    expect(WireEventSchema.parse(cancellable)).toEqual(cancellable);
    expect(WireEventSchema.safeParse({ type: 'run_cancellable' }).success).toBe(true);
  });

  it('carries a new type through a stream event line', () => {
    const line = { kind: 'event', event: { type: 'step_progress', name: 'x', bytes_done: 1 } };
    expect(StreamLineSchema.safeParse(line).success).toBe(true);
  });
});

describe('allowRunData', () => {
  const policy = { allow: ['networkId', 'ipRange', 'token'], sensitive: ['token'] };

  it('keeps an allowlisted key', () => {
    const event: WireEvent = { type: 'run_data', key: 'networkId', value: 2816 };
    expect(allowRunData(event, policy)).toEqual(event);
  });

  it('strips an unknown key', () => {
    expect(allowRunData({ type: 'run_data', key: 'homeDir', value: '/root' }, policy)).toBe(
      undefined
    );
  });

  it('masks a key the contract marks sensitive, and one whose name looks sensitive', () => {
    expect(allowRunData({ type: 'run_data', key: 'token', value: 'abc' }, policy)?.value).toBe(
      MASKED
    );
    const named = { allow: ['apiPassword'] };
    expect(allowRunData({ type: 'run_data', key: 'apiPassword', value: 'x' }, named)?.value).toBe(
      MASKED
    );
  });

  it('passes every other event through unchanged', () => {
    const event: WireEvent = { type: 'step_done', name: 'mount', duration_ms: 1 };
    expect(allowRunData(event, policy)).toBe(event);
  });
});

describe('run index row bounds (D4): cut, never refused', () => {
  it('cuts a step errorCode to 64 characters and retries to 16, and keeps bytesTotal', () => {
    const step = RunStepSchema.parse({
      name: 'transfer',
      durationMs: 5,
      errorCode: 'E'.repeat(200),
      retries: 40,
      bytesTotal: 4096,
    });
    expect(step.errorCode).toHaveLength(MAX_RUN_ERROR_CODE_CHARS);
    expect(step.retries).toBe(MAX_RUN_STEP_RETRIES);
    expect(step.bytesTotal).toBe(4096);
  });

  it('folds error_code, retries and bytes_total from raw reports within bounds', () => {
    const [step] = boundRunSteps([
      { name: 'transfer', duration_ms: 1, bytes_total: 2048, retries: 99 },
      { name: 'transfer', duration_ms: 4, error_code: 'X'.repeat(100) },
    ]);
    expect(step).toEqual({
      name: 'transfer',
      durationMs: 4,
      errorCode: 'X'.repeat(MAX_RUN_ERROR_CODE_CHARS),
      retries: MAX_RUN_STEP_RETRIES,
      bytesTotal: 2048,
    });
    expect(RunStepSchema.safeParse(step).success).toBe(true);
  });

  it('still refuses a step field outside the stored shape', () => {
    expect(RunStepSchema.safeParse({ name: 'a', durationMs: 1, bytesTotal: -1 }).success).toBe(
      false
    );
  });

  it('cuts row data to 16 keys and each value to 128 characters', () => {
    const many = Object.fromEntries(
      Array.from({ length: 20 }, (_, n) => [`key${n}`, 'v'.repeat(300)])
    );
    const data = RunDataSchema.parse(many);
    expect(Object.keys(data)).toHaveLength(MAX_RUN_DATA_KEYS);
    expect(Object.keys(data)[0]).toBe('key0');
    for (const value of Object.values(data)) expect(value).toHaveLength(MAX_RUN_DATA_VALUE_CHARS);
  });

  it('stores a number or boolean data value as text and drops an object value', () => {
    expect(RunDataSchema.parse({ networkId: 2816, ok: true, nested: { a: 1 } })).toEqual({
      networkId: '2816',
      ok: 'true',
    });
  });

  it('control: cuts a 17-item leftBehind to 16 instead of refusing it', () => {
    const over = Array.from({ length: MAX_LEFT_BEHIND_ITEMS + 1 }, (_, n) => item(n));
    const left = RunLeftBehindSchema.parse({ checked: true, items: over, cleanup: 'rdc x' });
    expect(left.items).toHaveLength(MAX_LEFT_BEHIND_ITEMS);
    expect(left.items[0]).toEqual(item(0));
    expect(left.checked).toBe(true);
  });

  it('cuts over-long leftBehind strings', () => {
    const left = RunLeftBehindSchema.parse({
      checked: false,
      items: [{ machine: 'm'.repeat(500), object: 'o'.repeat(500), state: 's'.repeat(500) }],
      cleanup: 'c'.repeat(5000),
    });
    expect(RunLeftBehindSchema.safeParse(left).success).toBe(true);
    expect(left.items[0]?.object.length).toBeLessThan(500);
    expect(left.cleanup?.length).toBeLessThan(5000);
  });
});

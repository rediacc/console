import { describe, expect, it } from 'vitest';
import {
  decideWake,
  FREE_BUDGET_SPENT,
  FreeMeter,
  METERED_CARD_HOLD_MS,
  METERED_IDLE_TAIL_MS,
  MIN_WAKE_SECONDS,
  SLICE_SECONDS,
} from '../free-meter';

function fixture(startMs = 1_000_000) {
  const clock = {
    t: startMs,
    now() {
      return this.t;
    },
  };
  return { clock, meter: new FreeMeter(clock) };
}

describe('free-meter', () => {
  it('charges a 3 s wake as 10 s', () => {
    const { clock, meter } = fixture();
    meter.start();
    clock.t += 3_000;
    expect(meter.stop()).toBe(MIN_WAKE_SECONDS);
    expect(meter.takeCharge()).toBe(10);
    expect(meter.takeCharge()).toBe(0);
  });

  it('charges whole seconds, truncating the fraction', () => {
    const { clock, meter } = fixture();
    meter.start();
    clock.t += 42_999;
    expect(meter.stop()).toBe(42);
  });

  it('a second start while open keeps the first start', () => {
    const { clock, meter } = fixture();
    meter.start();
    clock.t += 20_000;
    meter.start();
    clock.t += 20_000;
    expect(meter.stop()).toBe(40);
  });

  it('a crash between ticks charges no more than the last checkpoint', () => {
    const { clock, meter } = fixture();
    meter.start();
    clock.t += 30_000;
    expect(meter.tick()).toBe(30);
    clock.t += 25_000; // crash happens here, nothing recorded
    const revived = new FreeMeter(clock, JSON.parse(JSON.stringify(meter.state)));
    clock.t += 600_000; // the recovery reading is long after
    expect(revived.closeOrphan()).toBe(30);
    expect(revived.open).toBe(false);
  });

  it('an orphan with no tick beyond ready charges nothing', () => {
    const { clock, meter } = fixture();
    meter.start();
    clock.t += 50_000;
    expect(meter.closeOrphan()).toBe(0);
  });

  it('requests a slice at wake and when the open slices run low', () => {
    const { clock, meter } = fixture();
    meter.start();
    expect(meter.wantsSlice()).toBe(true);
    meter.grant(meter.sliceRequest());
    expect(meter.sliceRequest()).toBe(SLICE_SECONDS);
    expect(meter.wantsSlice()).toBe(false);
    clock.t += 44_000;
    expect(meter.wantsSlice()).toBe(false);
    clock.t += 1_000;
    expect(meter.wantsSlice()).toBe(true);
  });

  it('carries unspent slice seconds across a closed period', () => {
    const { clock, meter } = fixture();
    meter.start();
    meter.grant(60);
    clock.t += 20_000;
    meter.stop();
    expect(meter.state.granted).toBe(40);
  });

  it('signals zero only when the counter refused and the slices are spent', () => {
    const { clock, meter } = fixture();
    meter.start();
    meter.grant(60);
    clock.t += 55_000;
    meter.grant(0);
    expect(meter.atZero()).toBe(false);
    expect(meter.wantsSlice()).toBe(false);
    clock.t += 5_000;
    expect(meter.atZero()).toBe(true);
  });

  it('refuses a wake under 30 s remaining and admits 30 s', () => {
    expect(decideWake(29)).toEqual({ ok: false, code: FREE_BUDGET_SPENT });
    expect(decideWake(30)).toEqual({ ok: true });
  });

  it('exports the metered tail and hold of R54', () => {
    expect(METERED_IDLE_TAIL_MS).toBe(20_000);
    expect(METERED_CARD_HOLD_MS).toBe(90_000);
  });

  it('stop and tick with no open period are no-ops', () => {
    const { meter } = fixture();
    expect(meter.stop()).toBe(0);
    expect(meter.tick()).toBe(0);
    expect(meter.closeOrphan()).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import {
  FORK_STEP_CAPTIONS,
  FORK_STEP_MS,
  FORK_STEPS,
  FORK_WINDOWS_TEXT,
  forkAddressOf,
  forkCaptionsOf,
  forkWindowsLabelsOf,
  HOME_FORK_ADDRESS,
  ORDERS_SYSTEM,
  ordersOf,
} from '../fork-windows';

const english = (_key: string, fallback?: string) => fallback ?? '';

describe('the fork address windows', () => {
  it('inserts -fork-{tag} after the service, as the router names a fork', () => {
    const url = forkAddressOf(HOME_FORK_ADDRESS);
    expect(url.original).toBe('https://www.orders.fra-1.acme.example');
    expect(url.fork).toBe('https://www-fork-upgrade.orders.fra-1.acme.example');
    expect(url.inserted).toBe('-fork-upgrade');
    expect(url.head + url.tail).toBe(url.original);
  });

  it('keeps the copy at its count at the fork plus one test, while the live system keeps taking orders', () => {
    expect(ordersOf(0, 0)).toEqual({
      original: ORDERS_SYSTEM.orders + 2,
      atFork: ORDERS_SYSTEM.orders,
      test: false,
    });
    expect(ordersOf(1, 0).test).toBe(false);
    expect(ordersOf(2, 0)).toMatchObject({
      original: ORDERS_SYSTEM.orders + 4,
      atFork: ORDERS_SYSTEM.orders,
      test: true,
    });
    // A jump to a later step still shows the live system moved on; its own ticks count past that.
    expect(ordersOf(3, 0).original).toBe(ORDERS_SYSTEM.orders + 5);
    expect(ordersOf(3, 7).original).toBe(ORDERS_SYSTEM.orders + 9);
    expect(ordersOf(3, 7).atFork).toBe(ORDERS_SYSTEM.orders);
    expect(ORDERS_SYSTEM.upgraded).not.toBe(ORDERS_SYSTEM.version);
  });

  it('has a caption and a hold per step, six words or fewer, no em dash', () => {
    const captions = forkCaptionsOf(english);
    expect(captions).toHaveLength(FORK_STEPS.length);
    for (const step of FORK_STEPS) {
      const [key, text] = FORK_STEP_CAPTIONS[step];
      expect(key).toBe(`visual.captions.forkWindows.${step}`);
      expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(6);
      expect(text).not.toMatch(/—|–/);
      expect(FORK_STEP_MS[step]).toBeGreaterThanOrEqual(3000);
    }
  });

  it('reads its words from visual.forkWindows, in plain words with no em dash', () => {
    const labels = forkWindowsLabelsOf(english);
    for (const [name, [key, en]] of Object.entries(FORK_WINDOWS_TEXT)) {
      expect(key).toBe(`visual.forkWindows.${name}`);
      expect(labels[name as keyof typeof labels]).toBe(en);
      expect(en).not.toMatch(/—|–/);
    }
    expect(labels.blocked).toBe("Blocked: test copies can't email customers or take payments");
    expect(labels.copied).toContain('64 ms');
    expect(forkWindowsLabelsOf((key) => key).note).toBe('visual.forkWindows.note');
  });
});

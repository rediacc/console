import { describe, expect, it } from 'vitest';
import {
  createFullscreen,
  type FullscreenEnv,
  fullscreenZoom,
  MAX_ZOOM,
  swipeStep,
} from '../fullscreen';

function fakeEnv(nativeAllowed: boolean) {
  const log: string[] = [];
  let native = false;
  let scroll = 640;
  let view: ReturnType<typeof createFullscreen> | undefined;
  const env: FullscreenEnv = {
    requestNative: () => {
      native = nativeAllowed;
      return Promise.resolve(nativeAllowed);
    },
    exitNative: () => {
      native = false;
      log.push('exit-native');
    },
    nativeOn: () => native,
    pushHistory: () => log.push('push'),
    // The browser answers a back with a popstate.
    backHistory: () => {
      log.push('back');
      view?.onPop();
    },
    getScroll: () => scroll,
    setScroll: (y) => {
      scroll = y;
      log.push(`scroll:${y}`);
    },
    lockScroll: (on) => log.push(on ? 'lock' : 'unlock'),
    mark: (mode) => log.push(`mark:${mode}`),
    focusButton: () => log.push('focus'),
  };
  view = createFullscreen(env);
  return {
    view,
    log,
    setScroll: (y: number) => {
      scroll = y;
    },
    leaveNative: () => {
      native = false;
    },
  };
}

describe('the stage full-screen view', () => {
  it('opens in the browser full screen and closes through history, restoring scroll and focus', async () => {
    const { view, log, setScroll } = fakeEnv(true);
    await view.open();
    expect(view.isOpen()).toBe(true);
    expect(log).toEqual(['mark:native', 'push']);
    setScroll(0);
    view.close();
    expect(view.isOpen()).toBe(false);
    expect(log.slice(2)).toEqual(['back', 'exit-native', 'mark:null', 'scroll:640', 'focus']);
  });

  it('falls back to an overlay with the page scroll locked when full screen is refused', async () => {
    const { view, log } = fakeEnv(false);
    await view.open();
    expect(log).toEqual(['lock', 'mark:overlay', 'push']);
    view.close();
    expect(log).toContain('unlock');
    expect(view.isOpen()).toBe(false);
  });

  it('closes on the browser back without going back again', async () => {
    const { view, log } = fakeEnv(false);
    await view.open();
    view.onPop();
    expect(view.isOpen()).toBe(false);
    expect(log.filter((l) => l === 'back')).toHaveLength(0);
    view.onPop();
    expect(log.filter((l) => l === 'focus')).toHaveLength(1);
  });

  it('closes when the browser leaves full screen on its own (Esc)', async () => {
    const env = fakeEnv(true);
    await env.view.open();
    env.leaveNative();
    env.view.onNativeChange();
    expect(env.view.isOpen()).toBe(false);
    expect(env.log).toContain('back');
    expect(env.log).not.toContain('exit-native');
  });
});

describe('the swipe across the chat', () => {
  it('steps on a horizontal move of about 50px or more, and ignores vertical scrolls', () => {
    expect(swipeStep(-80, 10)).toBe('next');
    expect(swipeStep(80, -10)).toBe('prev');
    expect(swipeStep(-49, 0)).toBeNull();
    expect(swipeStep(-60, 90)).toBeNull();
    expect(swipeStep(50, 0)).toBe('prev');
  });
});

describe('fullscreenZoom', () => {
  it('keeps zoom 1 on a screen no larger than the design (the stage re-lays out instead)', () => {
    expect(fullscreenZoom(1320, 680)).toBe(1);
    expect(fullscreenZoom(1440, 600)).toBe(1);
    expect(fullscreenZoom(390, 844)).toBe(1);
  });

  it('grows the stage uniformly until it meets the width or the height', () => {
    expect(fullscreenZoom(1920, 1080)).toBe(1.45);
    expect(fullscreenZoom(2560, 1080)).toBe(1.58);
  });

  it('never zooms past the cap', () => {
    expect(fullscreenZoom(5120, 2880)).toBe(MAX_ZOOM);
  });

  it('returns 1 for a degenerate viewport', () => {
    expect(fullscreenZoom(0, 0)).toBe(1);
  });
});

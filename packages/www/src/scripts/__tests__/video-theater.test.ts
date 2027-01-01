import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The theater builds its DOM lazily (on the first open), so importing it in a node test touches no document; the
// player modules are stubbed so no chunk loads.
vi.mock('../tutorial-video-mount', () => ({
  mountPlayers: () => Promise.resolve(),
  whenVideoAppears: () => Promise.resolve(null),
  unmountPlayer: () => {},
}));

const {
  claimDataset,
  createStartGate,
  delayedPlayLosesSound,
  parseLead,
  parseUnlock,
  skipsHold,
  startPlan,
  unlockDuringHold,
  DEFAULT_LEAD_MS,
  MAX_LEAD_MS,
} = await import('../video-theater');

function fakeVideo() {
  return { play: vi.fn(() => Promise.resolve()) };
}

describe('createStartGate: the hold before the first play', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts at click + LEAD when the player is ready earlier', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    const video = fakeVideo();
    vi.advanceTimersByTime(300);
    gate.ready(video);
    expect(start).not.toHaveBeenCalled();
    expect(gate.holding).toBe(true);
    vi.advanceTimersByTime(1199);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(video);
    expect(gate.holding).toBe(false);
  });

  it('starts at ready when the player is later than the lead', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    vi.advanceTimersByTime(2400);
    expect(start).not.toHaveBeenCalled();
    expect(gate.holding).toBe(false);
    gate.ready(fakeVideo());
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a skip starts at once, inside the gesture, when the player exists', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    gate.ready(fakeVideo());
    vi.advanceTimersByTime(200);
    gate.skip();
    expect(start).toHaveBeenCalledTimes(1);
    // The timer is gone: the lead ending later does not start it a second time.
    vi.advanceTimersByTime(5000);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a skip before the player exists starts it the moment it does', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    gate.skip();
    expect(start).not.toHaveBeenCalled();
    expect(gate.holding).toBe(false);
    gate.ready(fakeVideo());
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a skip after the hold is a no-op', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    gate.ready(fakeVideo());
    vi.advanceTimersByTime(1500);
    gate.skip();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('Escape (close) during the hold does not play, not even when the lead ends or the player arrives', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    vi.advanceTimersByTime(500);
    gate.close();
    expect(gate.holding).toBe(false);
    vi.advanceTimersByTime(5000);
    gate.ready(fakeVideo());
    expect(start).not.toHaveBeenCalled();
  });

  it('a re-open after a close has no hold: it resumes at once', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    const video = fakeVideo();
    gate.ready(video);
    vi.advanceTimersByTime(1500);
    expect(start).toHaveBeenCalledTimes(1);
    gate.close();
    gate.reopen();
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenLastCalledWith(video);
  });

  it('a re-open after closing during the hold starts as soon as the player exists, with no new hold', () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    gate.close();
    gate.reopen();
    expect(gate.holding).toBe(false);
    gate.ready(fakeVideo());
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('lead 0 is the behaviour before the hold: no hold, start at ready', () => {
    const start = vi.fn();
    const gate = createStartGate(0, start);
    expect(gate.holding).toBe(false);
    gate.ready(fakeVideo());
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a first frame ready before the hold ends swaps the stand-in for the paused video, once, and still starts at the lead', () => {
    const start = vi.fn();
    const showFrame = vi.fn();
    const gate = createStartGate(1500, start, showFrame);
    gate.ready(fakeVideo());
    vi.advanceTimersByTime(400);
    gate.frameReady();
    expect(showFrame).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    // A later loadeddata/canplay/seeked does not swap twice.
    gate.frameReady();
    expect(showFrame).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1100);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('a first frame ready only after the hold ends keeps the stand-in path: no swap, start at ready', () => {
    const start = vi.fn();
    const showFrame = vi.fn();
    const gate = createStartGate(1500, start, showFrame);
    vi.advanceTimersByTime(2000);
    gate.ready(fakeVideo());
    gate.frameReady();
    expect(showFrame).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('no swap after a skip, a close, or with no hold at all', () => {
    for (const end of ['skip', 'close'] as const) {
      const showFrame = vi.fn();
      const gate = createStartGate(1500, vi.fn(), showFrame);
      gate[end]();
      gate.frameReady();
      expect(showFrame).not.toHaveBeenCalled();
    }
    const showFrame = vi.fn();
    const gate = createStartGate(0, vi.fn(), showFrame);
    gate.ready(fakeVideo());
    gate.frameReady();
    expect(showFrame).not.toHaveBeenCalled();
  });

  it('reduced motion changes nothing in the timing: the hold is the same, only the ring animation goes (CSS)', () => {
    const css = readFileSync(new URL('../../styles/video-theater.css', import.meta.url), 'utf8');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.video-theater-hold-fill\s*\{[^}]*animation:\s*none/);
    // The script itself never reads the motion setting, so the hold is identical.
    const script = readFileSync(new URL('../video-theater.ts', import.meta.url), 'utf8');
    expect(script).not.toMatch(/matchMedia/);
  });
});

describe('skipsHold: the keys that start the film at once', () => {
  it.each([
    [' ', true, false, true],
    ['Enter', true, false, true],
    // The close button's Enter is its own: it closes.
    ['Enter', true, true, false],
    [' ', true, true, false],
    // Escape closes (onKeyDown), it never plays.
    ['Escape', true, false, false],
    ['Tab', true, false, false],
    ['a', true, false, false],
    // After the hold the keys are the player's again.
    [' ', false, false, false],
    ['Enter', false, false, false],
  ])('%j holding=%s onClose=%s -> %s', (key, holding, onClose, expected) => {
    expect(skipsHold(key, holding, onClose)).toBe(expected);
  });
});

describe('parseLead: the ?lead= review aid', () => {
  it.each([
    ['', DEFAULT_LEAD_MS],
    ['?lead=', DEFAULT_LEAD_MS],
    ['?lead=abc', DEFAULT_LEAD_MS],
    ['?other=1', DEFAULT_LEAD_MS],
    ['?lead=0', 0],
    ['?lead=1500', 1500],
    ['?lead=2500', 2500],
    ['?lead=9000', MAX_LEAD_MS],
    ['?lead=-20', 0],
    ['?lead=1234.6', 1235],
    ['?x=1&lead=2500', 2500],
  ])('%s -> %d', (search, expected) => {
    expect(parseLead(search)).toBe(expected);
  });

  it('defaults to 1500 ms and caps at 3000 ms', () => {
    expect(DEFAULT_LEAD_MS).toBe(1500);
    expect(MAX_LEAD_MS).toBe(3000);
  });
});

describe('parseUnlock: the ?unlock= review aid for the Safari unlock', () => {
  it.each([
    ['', true],
    ['?unlock=', true],
    ['?unlock=1', true],
    ['?lead=2500', true],
    ['?unlock=0', false],
    ['?lead=1500&unlock=0', false],
  ])('%s -> %s', (search, expected) => {
    expect(parseUnlock(search)).toBe(expected);
  });
});

const ua = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  // iPadOS asks for the desktop site and reports a Mac; its touch points give it away.
  ipadDesktop:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  macFirefox:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
  linuxChrome:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  android:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};

describe('delayedPlayLosesSound: the WebKit branch that skips the hold', () => {
  it.each([
    ['iPhone Safari', ua.iphone, 5, true],
    ['iPhone Chrome (WebKit too)', ua.iphoneChrome, 5, true],
    ['iPad Safari', ua.ipad, 5, true],
    ['iPadOS desktop mode', ua.ipadDesktop, 5, true],
    ['Mac Safari', ua.macSafari, 0, true],
    ['Mac Chrome', ua.macChrome, 0, false],
    ['Mac Firefox', ua.macFirefox, 0, false],
    ['Linux Chrome', ua.linuxChrome, 0, false],
    ['Windows Edge', ua.edge, 0, false],
    ['Android Chrome', ua.android, 5, false],
  ])('%s -> %s', (_name, userAgent, maxTouchPoints, expected) => {
    expect(delayedPlayLosesSound({ userAgent, maxTouchPoints })).toBe(expected);
  });
});

describe('startPlan: hold or no hold, per browser', () => {
  const webkit = [
    ['iPhone Safari', ua.iphone, 5],
    ['iPad Safari', ua.ipad, 5],
    ['iPadOS desktop mode', ua.ipadDesktop, 5],
    ['Mac Safari', ua.macSafari, 0],
  ] as const;
  const chrome = [
    ['Mac Chrome', ua.macChrome, 0],
    ['Linux Chrome', ua.linuxChrome, 0],
    ['Android Chrome', ua.android, 5],
  ] as const;

  it.each(webkit)('%s holds by default, with the unlock', (_name, userAgent, maxTouchPoints) => {
    const nav = { userAgent, maxTouchPoints };
    expect(startPlan(nav, '')).toEqual({ lead: DEFAULT_LEAD_MS, unlock: true });
    expect(startPlan(nav, '?lead=2500')).toEqual({ lead: 2500, unlock: true });
  });

  it.each(webkit)('%s has no hold with ?unlock=0', (_name, userAgent, maxTouchPoints) => {
    const nav = { userAgent, maxTouchPoints };
    expect(startPlan(nav, '?unlock=0')).toEqual({ lead: 0, unlock: false });
    // Asking for a lead does not bring the hold back: it would cost the film its sound.
    expect(startPlan(nav, '?lead=2500&unlock=0')).toEqual({ lead: 0, unlock: false });
  });

  it.each(chrome)(
    '%s holds and is never unlocked, ?unlock=0 or not',
    (_name, userAgent, maxTouchPoints) => {
      const nav = { userAgent, maxTouchPoints };
      for (const search of ['', '?unlock=0'])
        expect(startPlan(nav, search)).toEqual({ lead: DEFAULT_LEAD_MS, unlock: false });
    }
  );
});

describe('unlockDuringHold: the hold depends on the answer to the unlock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A <video> whose play() is answered as WebKit answers it; `log` keeps the order and the volume of each call. */
  function webkitVideo(answer: () => Promise<void>) {
    const log: string[] = [];
    const video = {
      volume: 0.8,
      currentTime: 0,
      play: () => {
        log.push(`play at ${video.volume}`);
        return answer();
      },
      pause: () => void log.push(`pause at ${video.volume}`),
    };
    return { video, log };
  }
  const refused = () => Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
  const paused = () => Promise.reject(new DOMException('paused', 'AbortError'));

  it.each([
    ['our own pause aborts the play', paused],
    ['the play resolves', () => Promise.resolve()],
  ])('allowed (%s): the hold runs to its end', async (_name, answer) => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    const { video, log } = webkitVideo(answer);
    unlockDuringHold(video, gate, () => true);
    gate.ready(video);
    await vi.advanceTimersByTimeAsync(1499);
    expect(gate.holding).toBe(true);
    expect(start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(start).toHaveBeenCalledTimes(1);
    // Silent, and the visitor's volume is back.
    expect(log).toEqual(['play at 0', 'pause at 0']);
    expect(video.volume).toBe(0.8);
  });

  it('refused: the hold ends and the film starts when ready, not at the end of the lead', async () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    const { video } = webkitVideo(refused);
    unlockDuringHold(video, gate, () => true);
    gate.ready(video);
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.holding).toBe(false);
    expect(start).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('refused after another video took the stage: the old hold is left alone', async () => {
    const start = vi.fn();
    const gate = createStartGate(1500, start);
    const { video } = webkitVideo(refused);
    unlockDuringHold(video, gate, () => false);
    gate.ready(video);
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.holding).toBe(true);
    expect(start).not.toHaveBeenCalled();
  });

  it('no unlock once the hold is over: the film may be playing', () => {
    const gate = createStartGate(0, vi.fn());
    const { video, log } = webkitVideo(paused);
    unlockDuringHold(video, gate, () => true);
    expect(log).toEqual([]);
  });
});

describe('claimDataset: a page with two films', () => {
  it("leaves nothing of the first film on the stage, so the second never plays the first one's files", () => {
    const stage: DOMStringMap = {
      videoSrc: '/home.mp4',
      verticalSrc: '/home.vertical.mp4',
      sources: '{"en":{"mp4":"/home.mp4","poster":"/home.jpg"}}',
      hydrated: 'true',
    };
    claimDataset(stage, { videoSrc: '/film.mp4', subtitlesSrc: '/film.vtt', clickToLoad: '' });
    expect(stage).toEqual({ videoSrc: '/film.mp4', subtitlesSrc: '/film.vtt' });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dialogPipMode,
  exitPip,
  LEAVE_SETTLE_MS,
  leaveOutcome,
  type PipDocument,
  pipSupported,
  watchPip,
} from '../picture-in-picture';

/** A <video> stand-in that dispatches the picture-in-picture events up to its container. */
class FakeVideo extends EventTarget {
  paused = false;
  ended = false;
  attrs: Record<string, string> = {};
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
}

/** A container that sees its video's events in the capture phase, as the DOM delivers them. */
function stageWith(video: FakeVideo) {
  const videos = [video];
  const stage = Object.assign(new EventTarget(), { querySelectorAll: () => videos });
  const fire = (type: string) => {
    // EventTarget has no tree, so forward the event to the stage with the video as its target.
    const ev = new Event(type);
    Object.defineProperty(ev, 'target', { value: video });
    stage.dispatchEvent(ev);
  };
  return { stage, fire, videos };
}

const supported: PipDocument = { pictureInPictureEnabled: true };

const CHROMIUM =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
const FIREFOX = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0';
const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0';

function recorder() {
  const log: string[] = [];
  return {
    log,
    handlers: {
      suspend: () => log.push('suspend'),
      reopen: () => log.push('reopen'),
      close: () => log.push('close'),
    },
  };
}

describe('pipSupported', () => {
  it('needs the standard API turned on', () => {
    expect(pipSupported({ pictureInPictureEnabled: true })).toBe(true);
    expect(pipSupported({ pictureInPictureEnabled: false })).toBe(false);
    // Older Firefox: no API at all.
    expect(pipSupported({})).toBe(false);
  });
});

describe('dialogPipMode', () => {
  it('on in Chromium and Safari, which have the API and no entry of their own that bypasses it', () => {
    expect(dialogPipMode(supported, CHROMIUM)).toBe('on');
    expect(dialogPipMode(supported, SAFARI)).toBe('on');
  });
  it('off in Firefox even with the API (Firefox 162): its own toggle, menu and shortcut fire no events', () => {
    expect(dialogPipMode(supported, FIREFOX)).toBe('off');
    expect(dialogPipMode(supported, FIREFOX_ANDROID)).toBe('off');
  });
  it('off wherever the API is missing or turned off', () => {
    expect(dialogPipMode({}, CHROMIUM)).toBe('off');
    expect(dialogPipMode({ pictureInPictureEnabled: false }, CHROMIUM)).toBe('off');
    expect(dialogPipMode({}, FIREFOX)).toBe('off');
  });
});

describe('leaveOutcome', () => {
  it('still playing: back to the tab, the dialog reopens', () => {
    expect(leaveOutcome({ paused: false, ended: false })).toBe('reopen');
  });
  it('paused or ended: the floating window was closed, the dialog closes', () => {
    expect(leaveOutcome({ paused: true, ended: false })).toBe('close');
    expect(leaveOutcome({ paused: true, ended: true })).toBe('close');
    expect(leaveOutcome({ paused: false, ended: true })).toBe('close');
  });
});

describe('watchPip', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('enter suspends at once', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    expect(log).toEqual(['suspend']);
  });

  it('leave with the video playing reopens, after the settle delay', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    fire('leavepictureinpicture');
    expect(log).toEqual(['suspend']);
    vi.advanceTimersByTime(LEAVE_SETTLE_MS);
    expect(log).toEqual(['suspend', 'reopen']);
  });

  it('leave with the video paused closes', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    video.paused = true;
    fire('leavepictureinpicture');
    vi.advanceTimersByTime(LEAVE_SETTLE_MS);
    expect(log).toEqual(['suspend', 'close']);
  });

  it('reads the video after the settle delay, so a pause that lands after the event still closes', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    fire('leavepictureinpicture');
    video.paused = true;
    vi.advanceTimersByTime(LEAVE_SETTLE_MS);
    expect(log).toEqual(['suspend', 'close']);
  });

  it('entering again before the leave settles cancels the leave', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    fire('leavepictureinpicture');
    fire('enterpictureinpicture');
    vi.advanceTimersByTime(LEAVE_SETTLE_MS * 2);
    expect(log).toEqual(['suspend', 'suspend']);
  });

  it('the teardown unbinds and drops a pending leave', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    const off = watchPip(stage, supported, handlers);
    fire('enterpictureinpicture');
    fire('leavepictureinpicture');
    off();
    vi.advanceTimersByTime(LEAVE_SETTLE_MS);
    fire('enterpictureinpicture');
    expect(log).toEqual(['suspend']);
  });

  it('sets disablePictureInPicture when the API is absent (Firefox), and binds no events', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    const add = vi.spyOn(stage, 'addEventListener');
    watchPip(stage, {}, handlers, { observe: () => () => undefined });
    expect(video.attrs).toEqual({ disablepictureinpicture: '' });
    fire('enterpictureinpicture');
    expect(add).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });

  it('marks the <video> the player swaps in (the language switch), until the teardown', () => {
    const video = new FakeVideo();
    const { stage, videos } = stageWith(video);
    let changed: () => void = () => undefined;
    const disconnect = vi.fn();
    const off = watchPip(stage, {}, recorder().handlers, {
      observe: (_c, onChange) => {
        changed = onChange;
        return disconnect;
      },
    });
    const swapped = new FakeVideo();
    videos.splice(0, 1, swapped);
    changed();
    expect(swapped.attrs).toEqual({ disablepictureinpicture: '' });
    off();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('marks the videos and binds no events in Firefox with the API (Firefox 162)', () => {
    const video = new FakeVideo();
    const { stage, fire } = stageWith(video);
    const { log, handlers } = recorder();
    const add = vi.spyOn(stage, 'addEventListener');
    watchPip(stage, supported, handlers, { observe: () => () => undefined, userAgent: FIREFOX });
    expect(video.attrs).toEqual({ disablepictureinpicture: '' });
    fire('enterpictureinpicture');
    expect(add).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });

  it('leaves the videos alone where the API exists (Chromium, Safari)', () => {
    for (const userAgent of [CHROMIUM, SAFARI]) {
      const video = new FakeVideo();
      const { stage } = stageWith(video);
      const observe = vi.fn(() => () => undefined);
      watchPip(stage, supported, recorder().handlers, { observe, userAgent });
      expect(video.attrs).toEqual({});
      expect(observe).not.toHaveBeenCalled();
    }
  });
});

describe('exitPip (closing the dialog while its video floats)', () => {
  const node = (inside: boolean) => ({ contains: () => inside });

  it('exits when the floating video is in the dialog', async () => {
    const exitPictureInPicture = vi.fn(() => Promise.resolve());
    const floating = {} as Element;
    await exitPip({ pictureInPictureElement: floating, exitPictureInPicture }, node(true));
    expect(exitPictureInPicture).toHaveBeenCalledOnce();
  });

  it('leaves another video on the page floating', async () => {
    const exitPictureInPicture = vi.fn(() => Promise.resolve());
    await exitPip({ pictureInPictureElement: {} as Element, exitPictureInPicture }, node(false));
    expect(exitPictureInPicture).not.toHaveBeenCalled();
  });

  it('does nothing when nothing floats, or without the API (Firefox)', async () => {
    const exitPictureInPicture = vi.fn(() => Promise.resolve());
    await exitPip({ pictureInPictureElement: null, exitPictureInPicture }, node(true));
    await exitPip({}, node(true));
    expect(exitPictureInPicture).not.toHaveBeenCalled();
  });

  it('never rejects', async () => {
    const exitPictureInPicture = () => Promise.reject(new Error('InvalidStateError'));
    await expect(
      exitPip({ pictureInPictureElement: {} as Element, exitPictureInPicture }, node(true))
    ).resolves.toBeUndefined();
  });
});

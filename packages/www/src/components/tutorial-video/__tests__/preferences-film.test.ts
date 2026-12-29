import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindPreferences } from '../preferences';

/** The <video> as bindPreferences reads it: metadata loaded, one subtitles track in the given mode. */
function videoWith(mode: TextTrackMode, isDefault: boolean) {
  const track = { kind: 'subtitles', mode };
  let changed = () => {};
  const textTracks = Object.assign([track], {
    addEventListener: (_name: string, listener: () => void) => {
      changed = listener;
    },
    removeEventListener: () => {},
  });
  const video = {
    readyState: 1,
    volume: 1,
    muted: false,
    playbackRate: 1,
    textTracks,
    querySelector: () => (isDefault ? {} : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  return { track, video: video as unknown as HTMLVideoElement, change: () => changed() };
}

const setItem = vi.fn();
function store(prefs: object | null) {
  const getItem = (key: string) => (key === 'tvp-prefs' && prefs ? JSON.stringify(prefs) : null);
  vi.stubGlobal('window', { localStorage: { getItem, setItem, removeItem: () => {} } });
  vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1 });
}

describe('bindPreferences: subtitles', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setItem.mockReset();
  });

  it.each([
    ['nothing chosen, off at the start', null, 'disabled', false, 'disabled'],
    ['nothing chosen, on at the start', null, 'showing', true, 'showing'],
    ['on at the start, in a browser that ignores it (WebKit)', null, 'disabled', true, 'showing'],
    ['switched on by the viewer before', { captions: true }, 'disabled', false, 'showing'],
    ['switched off by the viewer before', { captions: false }, 'showing', true, 'disabled'],
  ] as const)('%s', (_name, prefs, before, isDefault, after) => {
    store(prefs);
    const { track, video } = videoWith(before, isDefault);
    bindPreferences(video, () => false);
    expect(track.mode).toBe(after);
  });

  it("keeps the viewer's choice only, not the start the player set itself", () => {
    store(null);
    const { track, video, change } = videoWith('disabled', true);
    bindPreferences(video, () => false);
    change();
    expect(setItem).not.toHaveBeenCalled();
    track.mode = 'disabled';
    change();
    expect(setItem).toHaveBeenCalledWith('tvp-prefs', '{"captions":false}');
  });

  it('are saved after native fullscreen, whose own changes are undone on leaving (bindNativeFullscreen)', () => {
    store({ captions: true });
    let fullscreen = false;
    const { track, video, change } = videoWith('showing', true);
    bindPreferences(video, () => fullscreen);

    fullscreen = true;
    track.mode = 'disabled';
    change();
    // Leaving puts the mode from before back, and the event arrives afterwards.
    track.mode = 'showing';
    fullscreen = false;
    change();
    expect(setItem).not.toHaveBeenCalled();

    track.mode = 'disabled';
    change();
    expect(setItem).toHaveBeenLastCalledWith('tvp-prefs', '{"captions":false}');
    track.mode = 'showing';
    change();
    expect(setItem).toHaveBeenLastCalledWith('tvp-prefs', '{"captions":true}');
  });
});

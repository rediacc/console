import { describe, expect, it } from 'vitest';
import { bindCaptionBelow } from '../captions-below';

/** A video with one track of subtitles, as far as the line below the picture reads it. */
function film() {
  const track = Object.assign(new EventTarget(), {
    kind: 'subtitles',
    activeCues: null as { text: string }[] | null,
  });
  const textTracks = Object.assign(new EventTarget(), { 0: track, length: 1 });
  const video = { textTracks } as unknown as HTMLVideoElement;
  const shown = new Set<string>();
  const line = {
    textContent: '',
    classList: {
      toggle: (name: string, on: boolean) => void (on ? shown.add(name) : shown.delete(name)),
    },
  };
  const say = (...texts: string[]) => {
    track.activeCues = texts.map((text) => ({ text }));
    track.dispatchEvent(new Event('cuechange'));
  };
  return { video, line, shown, say, element: line as unknown as HTMLDivElement };
}

describe('the subtitles in a line of their own below the picture', () => {
  it('shows each one as the track gives it, with its own line break', () => {
    const { video, element, line, shown, say } = film();
    bindCaptionBelow(video, element);
    say('Bir g\u00fcncelleme t\u00fcm\nsipari\u015fleri durdurdu.');
    expect(line.textContent).toBe('Bir g\u00fcncelleme t\u00fcm\nsipari\u015fleri durdurdu.');
    expect(shown.has('is-visible')).toBe(true);
  });

  it('is empty between two of them, and still after the player is gone', () => {
    const { video, element, line, shown, say } = film();
    const stop = bindCaptionBelow(video, element);
    say('One.');
    say();
    expect(line.textContent).toBe('');
    expect(shown.has('is-visible')).toBe(false);
    stop();
    say('Two.');
    expect(line.textContent).toBe('');
  });
});

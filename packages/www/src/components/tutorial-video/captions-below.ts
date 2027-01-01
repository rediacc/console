import { subtitlesTrack } from './preferences';

/**
 * The subtitles of a film in a line of their own below the picture (`.tvp-caption--below`), since the picture already
 * has words in the language the film speaks. The browser cannot draw them outside the <video>, so they are taken from
 * its track. Returns the teardown.
 */
export function bindCaptionBelow(video: HTMLVideoElement, line: HTMLDivElement): () => void {
  const track = subtitlesTrack(video);
  if (!track) return () => {};
  const show = () => {
    const cues = Array.from(track.activeCues ?? []) as VTTCue[];
    line.textContent = cues.map((cue) => cue.text).join('\n');
    line.classList.toggle('is-visible', cues.length > 0);
  };
  show();
  track.addEventListener('cuechange', show);
  // Switched off and on again between two of them, the line would still hold the one before.
  video.textTracks.addEventListener('change', show);
  return () => {
    track.removeEventListener('cuechange', show);
    video.textTracks.removeEventListener('change', show);
  };
}

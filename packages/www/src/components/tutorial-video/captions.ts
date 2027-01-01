/**
 * The word-by-word captions of the tutorial videos: each word lights up as it is spoken. The videos of the other pages have
 * their captions in the picture, so this file reaches only the help pages (scripts/tutorial-video-captions.ts).
 */

// Shape mirrors the `.words.json` sidecar emitted by `packages/www/scripts/lib/vtt-emit.ts::emitWordTimingsJson`, so extending either side means updating the other.
interface WordEntry {
  start: number;
  end: number;
  char: [number, number];
}

interface CueEntry {
  start: number;
  end: number;
  text: string;
  words: WordEntry[];
}

export interface WordsDoc {
  version: number;
  cues: CueEntry[];
}

// HTMLVideoElement.currentTime tracks the displayed-frame clock, which trails audio output by ~30-50 ms in most browsers, and our RAF tick adds one more vsync interval (~16 ms) of jitter on top. A small constant look-ahead keeps the active word aligned with what the viewer hears. Leading the audio is worse than trailing, so this stays at or below ~80 ms.
const HIGHLIGHT_LEAD_SEC = 0.06;

/**
 * Binary search the cue covering `t` in seconds. Returns -1 if t lies in a
 * gap between cues (e.g., during silent freezes between narrated steps).
 */
function findActiveCueIndex(cues: CueEntry[], t: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const c = cues[mid];
    if (t < c.start) hi = mid - 1;
    else if (t >= c.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

function findActiveWordIndex(words: WordEntry[], t: number): number {
  // Words inside a cue are typically <= 10 entries; linear is fastest.
  for (let i = 0; i < words.length; i++) {
    if (t >= words[i].start && t < words[i].end) return i;
  }
  // If we are past the last word's end but still inside the cue, keep the last word highlighted so the trailing punctuation doesn't visually "release" the highlight.
  return words.length > 0 && t >= words[words.length - 1].end ? words.length - 1 : -1;
}

/**
 * Render a cue's text as one <span> per word, applying `is-active` to the
 * matching word. The non-word characters between words (spaces, punctuation
 * that appears outside any word's char range) are emitted as text nodes so
 * the line wraps naturally.
 */
function renderCueIntoOverlay(el: HTMLDivElement, cue: CueEntry, activeWordIdx: number): void {
  el.replaceChildren();
  // Defensive fallback: a malformed sidecar (or a single-word phrase) lands here with one word entry covering the whole cue. Render as plain text so we don't paint the entire line in the active-word style.
  if (cue.words.length <= 1) {
    el.appendChild(document.createTextNode(cue.text));
    return;
  }
  let cursor = 0;
  for (let i = 0; i < cue.words.length; i++) {
    const w = cue.words[i];
    const [cs, ce] = w.char;
    if (cs > cursor) {
      el.appendChild(document.createTextNode(cue.text.substring(cursor, cs)));
    }
    const span = document.createElement('span');
    span.className = i === activeWordIdx ? 'tvp-caption-word is-active' : 'tvp-caption-word';
    span.textContent = cue.text.substring(cs, ce);
    el.appendChild(span);
    cursor = ce;
  }
  if (cursor < cue.text.length) {
    el.appendChild(document.createTextNode(cue.text.substring(cursor)));
  }
}

/** Fetch the words sidecar once; the returned cleanup drops a late answer. */
function fetchWords(url: string, onDoc: (doc: WordsDoc) => void): () => void {
  let cancelled = false;
  fetch(url)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((doc: WordsDoc) => {
      if (!cancelled) onDoc(doc);
    })
    .catch(() => undefined);
  return () => {
    cancelled = true;
  };
}

interface CaptionPaint {
  cueIdx: number;
  wordIdx: number;
  /** The cue currently painted into the DOM, if any. */
  domCue: CueEntry | null;
}

/** Bring the overlay in line with the active cue and word, repainting only what changed. */
function paintCaption(
  caption: HTMLDivElement,
  last: CaptionPaint,
  cue: CueEntry | null,
  cueIdx: number,
  wordIdx: number
): void {
  if (cueIdx !== last.cueIdx) {
    if (cue) {
      renderCueIntoOverlay(caption, cue, wordIdx);
      caption.classList.add('is-visible');
    } else {
      caption.replaceChildren();
      caption.classList.remove('is-visible');
    }
    last.domCue = cue;
  } else if (cue && wordIdx !== last.wordIdx && last.domCue === cue) {
    // Cue unchanged: only flip the is-active class on the relevant spans.
    const spans = caption.querySelectorAll<HTMLSpanElement>('.tvp-caption-word');
    spans.forEach((s, i) => {
      s.classList.toggle('is-active', i === wordIdx);
    });
  }
  last.cueIdx = cueIdx;
  last.wordIdx = wordIdx;
}

/** Word-by-word caption overlay driven by RAF + media events. Returns the teardown. */
function bindCaptionOverlay(
  video: HTMLVideoElement,
  caption: HTMLDivElement,
  cues: CueEntry[]
): () => void {
  let raf = 0;
  const last: CaptionPaint = { cueIdx: -2, wordIdx: -2, domCue: null };

  const tick = () => {
    const t = video.currentTime + HIGHLIGHT_LEAD_SEC;
    const cueIdx = findActiveCueIndex(cues, t);
    const cue = cueIdx >= 0 ? cues[cueIdx] : null;
    const wordIdx = cue ? findActiveWordIndex(cue.words, t) : -1;
    paintCaption(caption, last, cue, cueIdx, wordIdx);
    raf = requestAnimationFrame(tick);
  };

  const start = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  // A single tick after scrubbing so the overlay reflects the new position even while paused.
  const stepOnce = () => {
    cancelAnimationFrame(raf);
    tick();
    if (video.paused) cancelAnimationFrame(raf);
  };

  video.addEventListener('play', start);
  video.addEventListener('playing', start);
  video.addEventListener('pause', stop);
  video.addEventListener('ended', stop);
  video.addEventListener('seeked', stepOnce);
  video.addEventListener('loadedmetadata', stepOnce);

  // Initial paint.
  if (video.paused) {
    stepOnce();
  } else {
    start();
  }

  return () => {
    cancelAnimationFrame(raf);
    video.removeEventListener('play', start);
    video.removeEventListener('playing', start);
    video.removeEventListener('pause', stop);
    video.removeEventListener('ended', stop);
    video.removeEventListener('seeked', stepOnce);
    video.removeEventListener('loadedmetadata', stepOnce);
  };
}

export const captionKit = { fetchWords, bindCaptionOverlay };
export type CaptionKit = typeof captionKit;

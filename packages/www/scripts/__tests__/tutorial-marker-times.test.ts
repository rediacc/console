import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

/** The replay end of the last marker, which has no successor. */
const LAST_REPLAY_END_SEC = 10;

/**
 * Marker times belong to the cast, which every locale shares (review 292e26a5.1): a re-record once
 * moved only the English transcript's `at`, and the 12 other locales kept replaying windows of the
 * previous recording while the audio gate stayed green. Each case builds a scratch tree with one
 * cast in en and de, copies the scripts in, and runs them there.
 */
const wwwRoot = fileURLToPath(new URL('../..', import.meta.url));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'marker-times-'));
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));

type Event = { id: string; markerIndex: number; at: number; text: string };
const hash = (events: Event[]) =>
  crypto
    .createHash('sha256')
    .update(
      JSON.stringify(
        events.map((e) => ({ id: e.id, markerIndex: e.markerIndex, at: e.at, text: e.text }))
      )
    )
    .digest('hex');

const events = (lang: string, ats: number[]): Event[] =>
  ats.map((at, i) => ({ id: `C-0${i + 1}`, markerIndex: i, at, text: `${lang} step ${i + 1}` }));

function writePair(root: string, lang: string, ats: number[]): void {
  const evs = events(lang, ats);
  const tdir = path.join(root, 'src', 'data', 'tutorial-transcripts', lang);
  const ldir = path.join(root, 'src', 'data', 'tutorial-timeline', lang);
  fs.mkdirSync(tdir, { recursive: true });
  fs.mkdirSync(ldir, { recursive: true });
  fs.writeFileSync(
    path.join(tdir, 'C.json'),
    JSON.stringify({ cast: '/assets/tutorials/C.cast', language: lang, events: evs }, null, 2)
  );
  fs.writeFileSync(
    path.join(ldir, 'C.json'),
    JSON.stringify({
      version: 1,
      provider: 'voxcpm2',
      cast: '/assets/tutorials/C.cast',
      language: lang,
      transcriptHash: hash(evs),
      steps: evs.map((e, i) => ({
        id: e.id,
        markerIndex: e.markerIndex,
        narrationText: e.text,
        replayStartSec: e.at,
        replayEndSec: ats[i + 1] ?? LAST_REPLAY_END_SEC,
        audioSrc: `/assets/tutorials/audio/${lang}/C/${e.id}.mp3`,
      })),
    })
  );
}

function mkTree(enAts: number[], deAts: number[]): string {
  const root = fs.mkdtempSync(path.join(scratch, 'tree-'));
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  for (const script of ['validate-tutorial-audio.js', 'extract-tutorial-events.js']) {
    fs.copyFileSync(path.join(wwwRoot, 'scripts', script), path.join(root, 'scripts', script));
  }
  fs.symlinkSync(path.join(wwwRoot, '..', '..', 'node_modules'), path.join(root, 'node_modules'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  writePair(root, 'en', enAts);
  writePair(root, 'de', deAts);
  // The cast extract reads: a header line and one marker per event at the English times.
  const castDir = path.join(root, 'public', 'assets', 'tutorials');
  fs.mkdirSync(castDir, { recursive: true });
  fs.writeFileSync(
    path.join(castDir, 'C.cast'),
    [
      '{"version":2,"width":80,"height":24}',
      ...enAts.map((at, i) => JSON.stringify([at, 'm', `step ${i + 1}`])),
    ].join('\n')
  );
  return root;
}

const node = (root: string, script: string) =>
  spawnSync(process.execPath, [path.join(root, 'scripts', script)], {
    cwd: root,
    encoding: 'utf8',
  });

describe('tutorial marker times across locales', () => {
  it('passes when every locale carries the English marker times', () => {
    const res = node(mkTree([1, 4], [1, 4]), 'validate-tutorial-audio.js');
    expect(res.status, res.stdout + res.stderr).toBe(0);
  });

  it('CONTROL: fails a locale left on the previous recording, even with a self-consistent timeline', () => {
    const res = node(mkTree([1, 4], [1, 3]), 'validate-tutorial-audio.js');
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('events[1].at differs from the English transcript (3 vs 4)');
  });

  it('CONTROL: fails a timeline whose replay start is not its transcript marker time', () => {
    const root = mkTree([1, 4], [1, 4]);
    const file = path.join(root, 'src', 'data', 'tutorial-timeline', 'de', 'C.json');
    const timeline = JSON.parse(fs.readFileSync(file, 'utf8'));
    timeline.steps[1].replayStartSec = 3;
    fs.writeFileSync(file, JSON.stringify(timeline));
    const res = node(root, 'validate-tutorial-audio.js');
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('steps[1].replayStartSec differs from events[1].at');
  });

  it('CONTROL: fails a locale transcript whose English transcript is missing (review c791000a.2)', () => {
    const root = mkTree([1, 4], [1, 4]);
    fs.rmSync(path.join(root, 'src', 'data', 'tutorial-transcripts', 'en', 'C.json'));
    fs.rmSync(path.join(root, 'src', 'data', 'tutorial-timeline', 'en', 'C.json'));
    const res = node(root, 'validate-tutorial-audio.js');
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('has no English transcript');
  });

  it('extract skips a locale whose event ids do not match the English ones and leaves it as written (review c791000a.1)', () => {
    const root = mkTree([1, 4], [1, 3]);
    const file = path.join(root, 'src', 'data', 'tutorial-transcripts', 'de', 'C.json');
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    doc.events[1].id = 'C-09';
    fs.writeFileSync(file, JSON.stringify(doc, null, 2));
    const before = fs.readFileSync(file, 'utf8');
    const res = node(root, 'extract-tutorial-events.js');
    expect(res.status, res.stdout + res.stderr).toBe(0);
    expect(res.stderr).toContain(
      'Skipped src/data/tutorial-transcripts/de/C.json: its events do not match the English ids'
    );
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    // A count mismatch is skipped the same way.
    doc.events = doc.events.slice(0, 1);
    fs.writeFileSync(file, JSON.stringify(doc, null, 2));
    const short = node(root, 'extract-tutorial-events.js');
    expect(short.stderr).toContain('Skipped src/data/tutorial-transcripts/de/C.json');
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).events).toHaveLength(1);
  });

  it('extract carries the English marker times into the locale transcript and keeps its text', () => {
    const root = mkTree([1, 4], [1, 3]);
    const res = node(root, 'extract-tutorial-events.js');
    expect(res.status, res.stdout + res.stderr).toBe(0);
    expect(res.stdout).toContain(
      'Moved 1 marker time(s) in src/data/tutorial-transcripts/de/C.json'
    );
    const de = JSON.parse(
      fs.readFileSync(
        path.join(root, 'src', 'data', 'tutorial-transcripts', 'de', 'C.json'),
        'utf8'
      )
    );
    expect(de.events.map((e: Event) => e.at)).toEqual([1, 4]);
    expect(de.events.map((e: Event) => e.text)).toEqual(['de step 1', 'de step 2']);
  });
});

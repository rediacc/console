#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CAST_DIR = path.join(ROOT, 'public', 'assets', 'tutorials');
const TRANSCRIPT_DIR = path.join(ROOT, 'src', 'data', 'tutorial-transcripts');
const OUT_DIR = path.join(TRANSCRIPT_DIR, 'en');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function readMarkers(castPath) {
  const lines = fs.readFileSync(castPath, 'utf-8').split(/\r?\n/).filter(Boolean);
  const markers = [];

  for (let i = 1; i < lines.length; i++) {
    let event;
    try {
      event = JSON.parse(lines[i]);
    } catch {
      continue;
    }

    if (!Array.isArray(event) || event.length < 3) continue;
    const [at, type, value] = event;
    if (type !== 'm') continue;
    if (typeof at !== 'number' || typeof value !== 'string') continue;

    markers.push({ at, markerText: value });
  }

  return markers;
}

/**
 * Carry the cast's marker times into every locale transcript of the cast. The times belong to the
 * recording, which every locale shares; a locale left on the old times generates timelines that
 * replay windows of the previous recording (review 292e26a5.1). Only `at` moves, matched by event
 * id; text and every other field stay as written, and a locale whose events do not line up with
 * the English ones is reported and left alone (scaffold-locales owns that shape).
 */
function syncLocaleMarkerTimes(castKey, events) {
  const atById = new Map(events.map((e) => [e.id, e.at]));
  for (const lang of fs.readdirSync(TRANSCRIPT_DIR).sort((a, b) => a.localeCompare(b))) {
    if (lang === 'en') continue;
    const localePath = path.join(TRANSCRIPT_DIR, lang, `${castKey}.json`);
    if (!fs.existsSync(localePath)) continue;
    const doc = readJson(localePath);
    const localeEvents = Array.isArray(doc.events) ? doc.events : [];
    if (
      localeEvents.length !== events.length ||
      localeEvents.some((e, i) => e.id !== events[i].id)
    ) {
      console.warn(
        `Skipped ${path.relative(ROOT, localePath)}: its events do not match the English ids; run scaffold-locales`
      );
      continue;
    }
    let moved = 0;
    for (const event of localeEvents) {
      const at = atById.get(event.id);
      if (event.at !== at) {
        event.at = at;
        moved += 1;
      }
    }
    if (moved === 0) continue;
    fs.writeFileSync(localePath, `${JSON.stringify(doc, null, 2)}\n`, 'utf-8');
    console.log(`Moved ${moved} marker time(s) in ${path.relative(ROOT, localePath)}`);
  }
}

function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const castFiles = fs
    .readdirSync(CAST_DIR)
    .filter((f) => f.endsWith('.cast'))
    .sort((a, b) => a.localeCompare(b));

  for (const castFile of castFiles) {
    const castPath = path.join(CAST_DIR, castFile);
    const castKey = castFile.replace(/\.cast$/i, '');
    const markers = readMarkers(castPath);
    const outPath = path.join(OUT_DIR, `${castKey}.json`);

    const existing = fs.existsSync(outPath) ? readJson(outPath) : null;

    const events = markers.map((marker, index) => {
      const existingEvent = existing?.events?.[index];
      const event = {
        id: `${castKey}-${String(index + 1).padStart(2, '0')}`,
        markerIndex: index,
        at: marker.at,
        text: existingEvent?.text ?? `TODO: write transcript sentence for event ${index + 1}`,
      };
      // Preserve optional afterText (per-event post-command narration)
      if (typeof existingEvent?.afterText === 'string') {
        event.afterText = existingEvent.afterText;
      }
      // Preserve optional cardLabel (human-readable step-card caption, e.g.
      // "Create Config" for `rdc config init`). Authored by hand; not derivable
      // from the cast, so it must survive re-extraction like afterText.
      if (typeof existingEvent?.cardLabel === 'string') {
        event.cardLabel = existingEvent.cardLabel;
      }
      // Preserve optional prose / afterProse (written-doc narration variants used by the MDX tutorial pages + locale scaffolding). Hand-authored.
      if (typeof existingEvent?.prose === 'string') {
        event.prose = existingEvent.prose;
      }
      if (typeof existingEvent?.afterProse === 'string') {
        event.afterProse = existingEvent.afterProse;
      }
      return event;
    });

    const doc = {
      cast: `/assets/tutorials/${castFile}`,
      language: 'en',
      version: 1,
      // Preserve doc-level authored fields. title is the tutorial display name;
      // chapters maps storyboard scene.id -> human chapter label (drives the chapters.vtt labels). Both hand-authored, not derivable from the cast.
      ...(typeof existing?.title === 'string' ? { title: existing.title } : {}),
      ...(existing?.chapters && typeof existing.chapters === 'object'
        ? { chapters: existing.chapters }
        : {}),
      events,
      // Preserve narrations[] (non-cast scene audio: intro/slide/outro/browser
      // narrations) if present. Extract only refreshes cast-marker events;
      // narrations are authored separately and would otherwise be wiped.
      ...(Array.isArray(existing?.narrations) ? { narrations: existing.narrations } : {}),
    };

    fs.writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf-8');

    syncLocaleMarkerTimes(castKey, events);

    const preserved = events.filter((e) => !e.text.startsWith('TODO:')).length;
    const total = events.length;
    const label = existing ? `Updated (${preserved}/${total} preserved)` : 'Scaffolded';
    console.log(`${label} ${path.relative(ROOT, outPath)} (${total} events)`);
  }
}

run();

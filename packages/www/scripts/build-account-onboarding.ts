#!/usr/bin/env node
/**
 * Generates the onboarding splash content for the account portal from the
 * canonical tutorial transcripts in @packages/www/.
 *
 * Reads packages/www/src/data/account-onboarding.json and writes
 * private/account/web/src/data/onboarding-content.json.
 *
 * The generated file is imported by private/account/web/src/pages/TutorialSplash.tsx.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { localesOn, SITE_LOCALES } from '@rediacc/locales';
import { isEntryPoint } from '../../../scripts/lib/entry-point.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ACCOUNT_WEB_DIR = path.resolve(ROOT, '..', '..', 'private', 'account', 'web');

const MANIFEST_PATH = path.join(ROOT, 'src', 'data', 'account-onboarding.json');
const STORYBOARD_DIR = path.join(ROOT, 'src', 'data', 'tutorial-storyboard');
const TRANSCRIPT_DIR = path.join(ROOT, 'src', 'data', 'tutorial-transcripts');
const OUTPUT_PATH = path.join(ACCOUNT_WEB_DIR, 'src', 'data', 'onboarding-content.json');

/** Every open language of the site: the portal has the same ones, and no step falls back to English there. */
const LANGUAGES: readonly string[] = SITE_LOCALES;
/** The languages with narration. Their prose comes from the transcripts, the prose of the others from the manifest. */
const NARRATED: ReadonlySet<string> = new Set(localesOn('media'));

export interface ManifestStep {
  id: string;
  source?: 'manual' | 'storyboard';
  tutorial?: string;
  markerIndex?: number;
  titleKey: string;
  docsPath: string;
  shortProse: string;
  /** Prose of a manual step in every language, of a narrated step in the languages without narration. */
  prose?: Record<string, string>;
  command?: string;
  /** A widget step renders its own control in the portal and carries no command. */
  widget?: 'install-tabs';
  optional?: boolean;
}

interface Manifest {
  version: number;
  steps: ManifestStep[];
}

interface StoryboardScene {
  id: string;
  type: string;
  markerIndex?: number;
  card?: {
    commandFull?: string;
  };
}

interface Storyboard {
  draft?: boolean;
  scenes: StoryboardScene[];
}

interface TranscriptEvent {
  markerIndex?: number;
  prose?: string;
  text?: string;
}

interface TranscriptDoc {
  events?: TranscriptEvent[];
}

function readJson<T = unknown>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

function readStoryboard(slug: string): Storyboard {
  return readJson<Storyboard>(path.join(STORYBOARD_DIR, `${slug}.json`));
}

function readTranscript(slug: string, lang: string): TranscriptDoc | null {
  const filePath = path.join(TRANSCRIPT_DIR, lang, `${slug}.json`);
  if (!existsSync(filePath)) return null;
  return readJson<TranscriptDoc>(filePath);
}

function authored(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !value.startsWith('TODO:');
}

/** The prose that the manifest holds in a language. It refuses for the same reason as `resolveProse`. */
function manifestProse(step: ManifestStep, lang: string): string {
  const prose = step.prose?.[lang];
  if (authored(prose)) return prose;
  throw new Error(
    `Untranslated: ${lang} prose for step "${step.id}".\n` +
      `  Fix: prose.${lang} of the step in packages/www/src/data/account-onboarding.json`
  );
}

/**
 * Prose for one step in one language. REFUSES rather than falling back.
 *
 * WHY THERE IS NO ENGLISH FALLBACK ANY MORE. This function used to try the
 * locale's prose, then ENGLISH prose, then the locale's text, then ENGLISH
 * text. Combined with `authored()` returning false for a `TODO:` value, that
 * meant an untranslated string was RECOGNISED and then silently replaced with
 * English. Nothing failed, nothing warned, and the page shipped.
 *
 * It is not hypothetical: `chapters.cast-step-7` sat as a literal
 * `TODO: translate chapter (...)` in all twelve locales of
 * tutorial-backup-restore, and was found by a human reading the file rather
 * than by any gate. The fallback did not cause that gap, it CONCEALED it.
 *
 * The media pipeline covers every language that comes here (`NARRATED`), so a
 * missing translation is a defect rather than a condition to survive. Refusing
 * turns a silent English substitution into a build failure that names the
 * language and the exact file to fix.
 */
function resolveProse(
  step: ManifestStep,
  event: TranscriptEvent | undefined,
  enEvent: TranscriptEvent,
  isEnglish: boolean,
  lang: string,
  tutorial: string
): string {
  if (isEnglish) {
    // English is the source. `step.shortProse` is an authored override; the
    // transcript is the fallback WITHIN English, which is not a cross-language substitution and is therefore still legitimate.
    if (authored(step.shortProse)) return step.shortProse;
    if (authored(enEvent.prose)) return enEvent.prose;
    if (authored(enEvent.text)) return enEvent.text;
    throw new Error(
      `English prose missing for "${tutorial}" markerIndex ${step.markerIndex} (step "${step.id}")`
    );
  }

  if (event && authored(event.prose)) return event.prose;
  if (event && authored(event.text)) return event.text;

  const why = event ? 'is empty or still a TODO placeholder' : 'has no event at that markerIndex';
  throw new Error(
    `Untranslated: ${lang} prose for "${tutorial}" markerIndex ${step.markerIndex} ` +
      `(step "${step.id}") ${why}.\n` +
      `  Fix: packages/www/src/data/tutorial-transcripts/${lang}/${tutorial}.json\n` +
      `  This used to fall back to English silently. It no longer does: the media ` +
      `pipeline covers these ${NARRATED.size} languages, so a missing ` +
      `translation is a defect, not a condition to survive.`
  );
}

function buildStoryboardStep(step: ManifestStep) {
  if (!step.tutorial || typeof step.markerIndex !== 'number') {
    throw new Error(`Step "${step.id}" is missing tutorial or markerIndex`);
  }

  const storyboard = readStoryboard(step.tutorial);
  const castNarrated = storyboard.scenes.filter(
    (scene): scene is StoryboardScene & { markerIndex: number } =>
      scene.type === 'cast-narrated' && typeof scene.markerIndex === 'number'
  );

  const scene = castNarrated.find((s) => s.markerIndex === step.markerIndex);
  if (!scene) {
    throw new Error(
      `Step "${step.id}" references markerIndex ${step.markerIndex} in "${step.tutorial}" but no matching cast-narrated scene exists`
    );
  }

  // A widget step (the install tabs) is rendered by the portal, so the storyboard's
  // commandFull is not required and not emitted: the generated command is empty.
  const command = step.widget ? '' : scene.card?.commandFull?.trim();
  if (command === undefined || (!step.widget && !command)) {
    throw new Error(
      `Step "${step.id}" references "${step.tutorial}" markerIndex ${step.markerIndex} but the scene has no card.commandFull`
    );
  }

  const enTranscript = readTranscript(step.tutorial, 'en');
  if (!enTranscript || !Array.isArray(enTranscript.events)) {
    throw new Error(`English transcript missing for tutorial "${step.tutorial}"`);
  }

  const enEvent = enTranscript.events.find((e) => e.markerIndex === step.markerIndex);
  if (!enEvent) {
    throw new Error(
      `English transcript event missing for "${step.tutorial}" markerIndex ${step.markerIndex}`
    );
  }
  if (!authored(enEvent.prose) && !authored(enEvent.text)) {
    throw new Error(
      `English prose/text is missing or TODO for "${step.tutorial}" markerIndex ${step.markerIndex}`
    );
  }

  const prose: Record<string, string> = {};
  for (const lang of LANGUAGES) {
    if (!NARRATED.has(lang)) {
      prose[lang] = manifestProse(step, lang);
      continue;
    }
    const isEnglish = lang === 'en';
    const transcript = isEnglish ? enTranscript : readTranscript(step.tutorial, lang);
    const event = transcript?.events?.find((e) => e.markerIndex === step.markerIndex);
    prose[lang] = resolveProse(step, event, enEvent, isEnglish, lang, step.tutorial);
  }

  return {
    id: step.id,
    titleKey: step.titleKey,
    docsPath: step.docsPath,
    ...(step.widget ? { widget: step.widget } : {}),
    command,
    optional: step.optional ?? false,
    prose,
  };
}

function buildManualStep(step: ManifestStep) {
  const command = step.command?.trim();
  if (!command) {
    throw new Error(`Manual step "${step.id}" is missing command`);
  }
  if (!authored(step.shortProse)) {
    throw new Error(`Manual step "${step.id}" is missing or TODO shortProse`);
  }

  const prose: Record<string, string> = {};
  for (const lang of LANGUAGES) {
    prose[lang] = lang === 'en' ? step.shortProse : manifestProse(step, lang);
  }

  return {
    id: step.id,
    titleKey: step.titleKey,
    docsPath: step.docsPath,
    command,
    optional: step.optional ?? false,
    prose,
  };
}

export function buildStep(step: ManifestStep) {
  if (step.source === 'manual') {
    return buildManualStep(step);
  }
  return buildStoryboardStep(step);
}

function run(): void {
  const manifest = readJson<Manifest>(MANIFEST_PATH);

  const seenIds = new Set<string>();
  for (const step of manifest.steps) {
    if (seenIds.has(step.id)) {
      throw new Error(`Duplicate step id "${step.id}" in account-onboarding.json`);
    }
    seenIds.add(step.id);
  }

  const steps = manifest.steps.map((step) => buildStep(step));

  const output = {
    version: manifest.version,
    locales: LANGUAGES,
    steps,
  };

  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf-8');
  console.log(`Generated ${path.relative(ROOT, OUTPUT_PATH)} with ${steps.length} steps`);
}

if (isEntryPoint(import.meta.filename)) run();

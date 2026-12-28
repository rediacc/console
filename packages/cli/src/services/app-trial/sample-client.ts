/**
 * Gets the makers' sample files for one image from the account server (`POST app-lookup/sample`) and reads them. Only what the
 * reader takes out goes on; the texts end here, and no model ever sees one.
 */
import { parseImageRef } from '@rediacc/shared/app-lookup';
import type { AppSummaryFacts, SampleUnclear } from '@rediacc/shared/app-summary';
import { z } from 'zod';
import { accountServerFetch } from '../account/account-client.js';
import { type ExecutorPrincipal, withExecutorPrincipal } from '../account/executor-principal.js';
import type { FoundApp } from './lookup-client.js';
import { isPageName, readSample, type SampleOf, type SampleReading } from './sample-file.js';

const ROUTE = '/account/api/v1/app-lookup/sample';
const MAX_TEXT = 32 * 1024;

const textSchema = z.string().max(MAX_TEXT);
const answerSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('found'),
    repository: z.string().regex(/^[\w.-]{1,100}\/[\w.-]{1,100}$/),
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    isOtherVersion: z.boolean(),
    files: z
      .array(
        z.object({
          file: z.string().regex(/^(?!.*\.\.)[\w./-]{1,120}$/),
          /** Absent for a file that the server could not read or that is too long. */
          text: textSchema.optional(),
          settings: textSchema.optional(),
        })
      )
      .max(4),
  }),
  z.object({ status: z.literal('no_project') }),
  z.object({ status: z.literal('unavailable') }),
]);
type FoundSample = Extract<z.infer<typeof answerSchema>, { status: 'found' }>;
type UsefulReading = Extract<SampleReading, { answers: unknown }>;

type Sought = Pick<FoundApp, 'image' | 'version' | 'otherPlace'>;

export interface MakersSample {
  /** As the summary for the person says it. */
  sample: AppSummaryFacts['sample'];
  /** What the file answers, when it answers something. */
  reading?: UsefulReading;
}

const NONE: MakersSample = { sample: { state: 'none' } };
/** The server could not look now. Then nothing is known, which is not the same as no file. */
const UNAVAILABLE: MakersSample = { sample: { state: 'unavailable' } };

/** Whether a file that names the version `named` is for another one than `installed`; `latest` and the like say nothing. */
function isForAnother(named: string | undefined, installed: string | undefined): boolean {
  const [file, own] = [named, installed].map((text) => text?.replace(/^v/, '') ?? '');
  if (!/^\d/.test(file) || !/^\d/.test(own)) return false;
  return own !== file && !own.startsWith(`${file}.`);
}

/** A file that compose joins to another one by itself: neither of the two alone is what runs. */
const isJoined = (file: string): boolean => /override/i.test(file.split('/').at(-1) ?? '');

/** One file as it is judged; one without a text cannot be. */
function readingOf(
  { file, text, settings }: FoundSample['files'][number],
  images: Pick<SampleOf, 'image' | 'also'>
): SampleReading {
  if (isJoined(file)) return { state: 'unclear', why: ['other_file'] };
  if (text === undefined) return { state: 'unclear', why: ['text'] };
  return readSample(text, { ...images, file, settings });
}

const whyOf = (readings: readonly SampleReading[]): SampleUnclear[] =>
  [
    ...new Set(readings.flatMap((reading) => (reading.state === 'unclear' ? reading.why : []))),
  ].sort((one, other) => one.localeCompare(other, 'en'));

/** What the files say when none of them answers. */
function withoutAnswer(readings: readonly SampleReading[]): MakersSample {
  const why = whyOf(readings);
  if (why.length > 0) return { sample: { state: 'unclear', why } };
  const isOther = readings.some(({ state }) => state === 'other_image');
  return isOther ? { sample: { state: 'other_image' } } : NONE;
}

/**
 * All files are judged. What any of them wants, or what of it is not understood, is told, whatever a kinder one says. Then
 * only a compose file that is understood whole still answers, since a page never is.
 */
export function sampleFrom(
  { files, ...from }: FoundSample,
  { image: name, version: installed, otherPlace }: Sought
): MakersSample {
  const image = parseImageRef(name);
  if (!image) return NONE;
  const images = { image, also: otherPlace ? parseImageRef(otherPlace) : undefined };
  const readings = files.map((one) => readingOf(one, images));
  const why = whyOf(readings);
  for (const [at, reading] of readings.entries()) {
    const { file } = files[at];
    if (!('answers' in reading) || (why.length > 0 && isPageName(file))) continue;
    const sample = readFrom(from, file, reading, { name, installed });
    return { sample: { ...sample, ...(why.length > 0 ? { alsoUnclear: why } : {}) }, reading };
  }
  return withoutAnswer(readings);
}

/** Where a file that answers comes from, with the version and the name that it uses itself. */
function readFrom(
  { repository, commit, isOtherVersion }: Omit<FoundSample, 'files'>,
  file: string,
  { answers: { version, image } }: UsefulReading,
  { name, installed }: { name: string; installed?: string }
): Extract<AppSummaryFacts['sample'], { state: 'read' }> {
  return {
    ...{ state: 'read', repository, file, commit },
    isOtherVersion: isOtherVersion || isForAnother(version, installed),
    ...(version ? { version } : {}),
    ...(image === name ? {} : { namesOther: image }),
  };
}

/** The makers' sample for an app that the search found. */
export async function makersSample(
  app: Sought & Pick<FoundApp, 'digest'>,
  principal: ExecutorPrincipal
): Promise<MakersSample> {
  const { image, version, digest } = app;
  const named = `${image}${version ? `:${version}` : ''}@${digest}`;
  try {
    const answer = answerSchema.parse(
      await withExecutorPrincipal(principal, () =>
        accountServerFetch(ROUTE, { method: 'POST', body: { image: named }, ipRebind: false })
      )
    );
    if (answer.status === 'unavailable') return UNAVAILABLE;
    return answer.status === 'found' ? sampleFrom(answer, app) : NONE;
  } catch {
    return UNAVAILABLE;
  }
}

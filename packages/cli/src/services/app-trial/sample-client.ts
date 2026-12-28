/**
 * Gets the makers' sample files for one image from the account server (`POST app-lookup/sample`) and reads them. Only what the
 * reader takes out goes on; the texts end here, and no model ever sees one.
 */
import { parseImageRef } from '@rediacc/shared/app-lookup';
import type { AppSummaryFacts } from '@rediacc/shared/app-summary';
import { z } from 'zod';
import { accountServerFetch } from '../account/account-client.js';
import { type ExecutorPrincipal, withExecutorPrincipal } from '../account/executor-principal.js';
import type { FoundApp } from './lookup-client.js';
import { readSample, type SampleReading } from './sample-file.js';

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
          text: textSchema,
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

/**
 * The first file that starts any program decides. When it is not understood, or starts another image, no file behind it may
 * stand in for it: a kinder one would hide what the first one wants.
 */
export function sampleFrom(
  { files, ...from }: FoundSample,
  { image: name, version: installed, otherPlace }: Sought
): MakersSample {
  const image = parseImageRef(name);
  if (!image) return NONE;
  const also = otherPlace ? parseImageRef(otherPlace) : undefined;
  for (const { file, text, settings } of files) {
    const reading = readSample(text, { image, also, file, settings });
    if (reading.state === 'none') continue;
    if (!('answers' in reading)) return { sample: reading };
    return { sample: readFrom(from, file, reading, installed), reading };
  }
  return NONE;
}

/** Where a file that answers comes from, with the version that it names itself. */
function readFrom(
  { repository, commit, isOtherVersion }: Omit<FoundSample, 'files'>,
  file: string,
  { answers: { version } }: UsefulReading,
  installed: string | undefined
): AppSummaryFacts['sample'] {
  return {
    ...{ state: 'read', repository, file, commit },
    isOtherVersion: isOtherVersion || isForAnother(version, installed),
    ...(version ? { version } : {}),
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

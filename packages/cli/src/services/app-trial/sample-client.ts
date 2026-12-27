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

export interface MakersSample {
  /** As the summary for the person says it. */
  sample: AppSummaryFacts['sample'];
  /** What the file answers, when it answers something. */
  reading?: UsefulReading;
  /** The server could not look now. Then nothing is known, which is not the same as no file. */
  isUnavailable?: true;
}

const NONE: MakersSample = { sample: { state: 'none' } };

/** The first file that is about this image decides, also when it wants what no app gets; a kinder one behind it does not count. */
export function sampleFrom({ files, ...from }: FoundSample, imageName: string): MakersSample {
  const image = parseImageRef(imageName);
  if (!image) return NONE;
  const states = new Set<SampleReading['state']>();
  for (const { file, text, settings } of files) {
    const reading = readSample(text, { image, settings });
    if (reading.state === 'refused') return { sample: { state: 'refused', why: reading.why } };
    if ('answers' in reading) {
      const { repository, commit, isOtherVersion } = from;
      return {
        sample: { state: 'read', repository, file, commit, isOtherVersion },
        reading,
      };
    }
    states.add(reading.state);
  }
  if (states.has('unclear_program')) return { sample: { state: 'unclear_program' } };
  return states.has('other_image') ? { sample: { state: 'other_image' } } : NONE;
}

/** The makers' sample for an app that the search found. */
export async function makersSample(
  { image, version, digest }: Pick<FoundApp, 'image' | 'version' | 'digest'>,
  principal: ExecutorPrincipal
): Promise<MakersSample> {
  const named = `${image}${version ? `:${version}` : ''}@${digest}`;
  try {
    const answer = answerSchema.parse(
      await withExecutorPrincipal(principal, () =>
        accountServerFetch(ROUTE, { method: 'POST', body: { image: named }, ipRebind: false })
      )
    );
    if (answer.status === 'unavailable') return { ...NONE, isUnavailable: true };
    return answer.status === 'found' ? sampleFrom(answer, named) : NONE;
  } catch {
    return { ...NONE, isUnavailable: true };
  }
}

/**
 * The facts of the summary, each held to a form. Many come out of files and pages of strangers, and a name with a sentence in
 * it would speak in our voice: what does not fit makes the whole summary fail and is never repaired.
 */
import { z } from 'zod';

const plain = (pattern: RegExp) => z.string().regex(pattern);
const names = (pattern: RegExp) => z.array(plain(pattern)).max(200).readonly();
const repository = plain(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/);
const imageName = plain(/^[a-z0-9][a-z0-9._/-]{0,199}$/);
const version = plain(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/);
const settingName = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const slug = plain(/^[a-z0-9][a-z0-9._-]{0,62}$/i);

export const SAMPLE_LEFT_OUT = [
  ...['command', 'device', 'extra_rights', 'host_folder', 'host_time', 'network', 'other_file'],
  ...['other_program', 'port', 'secret_file', 'settings', 'special_volume', 'system_folder'],
  ...['unknown_setting', 'user'],
] as const;
export type SampleLeftOut =
  | ('command' | 'device' | 'extra_rights' | 'host_folder' | 'host_time' | 'network')
  | ('other_file' | 'other_program' | 'port' | 'secret_file' | 'settings' | 'special_volume')
  | ('system_folder' | 'unknown_setting' | 'user');

const website = z
  .url({ protocol: /^https$/ })
  .max(200)
  .refine((text) => new URL(text).username === '' && new URL(text).password === '');

export const appSummaryFacts = z.strictObject({
  /** The name the person gave or the search found: letters, digits and a few signs of names. */
  app: plain(/^[\p{L}\p{N}][\p{L}\p{N} ._+-]{0,59}$/u),
  image: z.strictObject({
    name: imageName,
    version: version.optional(),
    digest: plain(/^sha256:[a-f0-9]{64}$/),
    origin: z.strictObject({
      mark: z.enum(['docker_official', 'docker_verified']).optional(),
      link: z.enum(['same_owner', 'both_directions']).optional(),
      why: z.enum(['no_source', 'other_source', 'not_named', 'only_named', 'fork']).optional(),
      needsOwnYes: z.boolean(),
    }),
    project: z
      .strictObject({
        repository,
        stars: z.number().int().nonnegative(),
        createdAt: z.iso.date(),
        website: website.optional(),
        /** The newest release, when the image is an older version. */
        newerVersion: version.optional(),
      })
      .optional(),
    otherPlace: imageName.optional(),
  }),
  isSearchComplete: z.boolean(),
  hasMoreProjects: z.boolean(),
  today: z.iso.date(),
  sample: z.discriminatedUnion('state', [
    z.strictObject({
      state: z.literal('read'),
      repository,
      file: plain(/^(?!.*\.\.)[\w./-]{1,120}$/),
      commit: plain(/^[a-f0-9]{40}$/),
      isOtherVersion: z.boolean(),
    }),
    z.strictObject({
      state: z.literal('refused'),
      why: z
        .array(
          z.enum(['docker_socket', 'host_folder', 'host_network', 'privileged', 'unknown_option'])
        )
        .min(1)
        .readonly(),
    }),
    z.strictObject({ state: z.enum(['other_image', 'unclear_program', 'none']) }),
  ]),
  leftOut: z
    .array(z.enum(SAMPLE_LEFT_OUT as unknown as [SampleLeftOut, ...SampleLeftOut[]]))
    .readonly(),
  secretNames: names(settingName),
  /** Settings of the maker's file that have no value there. */
  needsSettings: names(settingName),
  /** A database that the file names and our setup does not bring. */
  missingDatabase: z.literal('mongodb').optional(),
  /** The day of the test start; null when none ran, and then nothing is said about one. */
  testedAt: z.iso.date().nullable(),
  machine: slug,
  repository: slug,
  address: plain(/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/).optional(),
  audience: z.enum(['nobody', 'signed_in']),
  webPort: z.number().int().min(1).max(65_535).optional(),
  memoryGb: z.number().positive().max(4096),
  diskGb: z.number().positive().max(1_000_000),
  keptFolders: names(/^(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/),
  helpers: z
    .array(z.enum(['postgresql', 'mariadb', 'redis']))
    .max(3)
    .readonly(),
  otherPorts: names(/^[1-9]\d{0,4}\/(?:tcp|udp)$/),
  licence: z.enum(['none', 'terms', 'paid', 'unknown']),
  hasOpenSetupPage: z.boolean(),
});

export interface AppSummaryFacts extends z.infer<typeof appSummaryFacts> {}

/** A fact without its form. It says which one, and never what stood there. */
export class SummaryFactError extends Error {
  readonly code = 'SUMMARY_FACT_REFUSED';

  constructor(readonly fact: string) {
    super(`The summary cannot be made: ${fact} has no valid form.`);
    this.name = 'SummaryFactError';
  }
}

/** The facts in the order of the form, or a SummaryFactError. */
export function factsOf(given: unknown): AppSummaryFacts {
  const read = appSummaryFacts.safeParse(given);
  if (read.success) return read.data;
  const path = read.error.issues[0]?.path.filter((part) => typeof part === 'string') ?? [];
  throw new SummaryFactError(path.join('.') || 'a fact');
}

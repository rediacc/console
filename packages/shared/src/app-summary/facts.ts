/**
 * The facts of the summary, each held to a form. Many come out of files and pages of strangers, and a name with a sentence in
 * it would speak in our voice: what does not fit makes the whole summary fail and is never repaired.
 */
import { z } from 'zod';
import { accountOf, parseImageRef } from '../app-lookup/index.js';

const plain = (pattern: RegExp) => z.string().regex(pattern);
const names = (pattern: RegExp) =>
  z
    .array(plain(pattern).max(200))
    .max(200)
    .refine((all) => new Set(all).size === all.length)
    .readonly();
const repository = plain(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/);
const imageName = plain(/^[a-z0-9][a-z0-9._/-]{0,199}$/);
/** An image in one of the two registries that the search reads, without version and digest. */
const foundImage = imageName.refine((name) => {
  const image = parseImageRef(name);
  return image !== undefined && image.tag === undefined;
});
const version = plain(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/);
const settingName = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const slug = plain(/^[a-z0-9][a-z0-9._-]{0,62}$/i);

/** What a maker's file wanted, was understood, and is not given to the app. */
export const SAMPLE_LEFT_OUT = [
  ...(['command', 'host_time', 'labels', 'resources', 'settings'] as const),
  ...(['system_folder', 'user'] as const),
] as const;
export type SampleLeftOut = (typeof SAMPLE_LEFT_OUT)[number];
/** What of a maker's file is not understood, or is more than any app gets. Its absence says nothing: no reader finds all. */
export const SAMPLE_UNCLEAR = [
  ...(['command_line', 'device', 'docker_socket', 'extra_rights', 'host_folder'] as const),
  ...(['host_network', 'image_name', 'network', 'other_file', 'port', 'privileged'] as const),
  ...(['several_programs', 'text', 'unknown_setting', 'volume'] as const),
] as const;
export type SampleUnclear = (typeof SAMPLE_UNCLEAR)[number];

/** Each word once. */
const wordsOf = <T extends string>(words: readonly [T, ...T[]]) =>
  z
    .array(z.enum(words))
    .max(words.length)
    .refine((all) => new Set(all).size === all.length)
    .readonly();
/** At most four plain words in one script. What they say is not judged: the page shows them as code, apart from our words. */
const APP_NAME =
  /^(?=.{1,40}$)[A-Za-z0-9\u00c0-\u024f][\w\u00c0-\u024f.+-]*(?: [A-Za-z0-9\u00c0-\u024f][\w\u00c0-\u024f.+-]*){0,3}$/i;
const port = (text: string) => Number(text.split('/')[0]) <= 65_535;

const website = z
  .url({ protocol: /^https$/ })
  .max(200)
  .refine((text) => new URL(text).username === '' && new URL(text).password === '');

const facts = z.strictObject({
  /** The name the person gave, or the last name of the image where that one has no such form. */
  app: plain(APP_NAME),
  image: z.strictObject({
    name: foundImage,
    version: version.optional(),
    digest: plain(/^sha256:[a-f0-9]{64}$/),
    origin: z.strictObject({
      mark: z.enum(['docker_official', 'docker_verified']).optional(),
      link: z.enum(['same_owner', 'both_directions']).optional(),
      why: z.enum(['no_source', 'other_source', 'not_named', 'only_named', 'fork']).optional(),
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
    otherPlace: foundImage.optional(),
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
      /** The version that the file itself names. */
      version: version.optional(),
      /** The name under which the file starts the app, when that is its place in the other registry. */
      namesOther: foundImage.optional(),
      /** What the makers' other files want or what of them is not understood. */
      alsoUnclear: wordsOf(SAMPLE_UNCLEAR).optional(),
    }),
    z.strictObject({ state: z.literal('unclear'), why: wordsOf(SAMPLE_UNCLEAR) }),
    z.strictObject({ state: z.enum(['other_image', 'none', 'unavailable']) }),
  ]),
  leftOut: wordsOf(SAMPLE_LEFT_OUT),
  /** Folders of the machine, and storage of others, that the file wants to share with the app. */
  hostFolders: names(/^[\w./-]{1,200}$/),
  /** Images beside the app that it does not get. */
  otherPrograms: names(/^[a-z0-9][a-z0-9._/:-]{0,199}$/),
  secretNames: names(settingName),
  /** Settings of the maker's file that have no value there. */
  needsSettings: names(settingName),
  /** A database that the file names and our setup does not bring. */
  missingDatabase: z.literal('mongodb').optional(),
  /** The day of the test start; null when none ran, and then nothing is said about one. */
  testedAt: z.iso.date().nullable(),
  machine: slug,
  /** The name of the team of the machine, for a person who belongs to more than one. */
  team: plain(/^[^\p{C}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}]{1,60}$/u).optional(),
  /** The machine itself: a name can be given to another one. It is in the mark and not on the page. */
  machineId: plain(/^[a-f0-9]{64}$/),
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
  otherPorts: names(/^[1-9]\d{0,4}\/(?:tcp|udp)$/).refine((all) => all.every(port)),
  licence: z.enum(['none', 'terms', 'paid', 'unknown']),
  hasOpenSetupPage: z.boolean(),
});

type Facts = z.infer<typeof facts>;
type Image = Facts['image'];

/** What the parts say of each other. A fact that contradicts another one was not found by our search. */
const AGREEMENTS: [path: string[], holds: (image: Image) => boolean][] = [
  // Docker keeps the official images under names without an account, and no other image is one.
  [
    ['image', 'origin'],
    ({ name, origin: { mark } }) => mark !== 'docker_official' || !name.includes('/'),
  ],
  // Docker Hub checks publishers of its own registry alone.
  [
    ['image', 'origin'],
    ({ name, origin: { mark } }) =>
      mark !== 'docker_verified' ||
      (parseImageRef(name)?.registry === 'docker' && name.includes('/')),
  ],
  // A project is tied to the image, or there is a reason why none is.
  [['image', 'project'], ({ project, origin: { link } }) => (project === undefined) === !link],
  [
    ['image', 'origin'],
    ({ origin: { link, why } }) => (link === undefined) === (why !== undefined),
  ],
  [
    ['image', 'project'],
    ({ name, project, origin: { link } }) => {
      const image = parseImageRef(name);
      const owner = project?.repository.split('/')[0].toLowerCase();
      return link !== 'same_owner' || (image !== undefined && accountOf(image) === owner);
    },
  ],
];

export const appSummaryFacts = facts.superRefine(({ image }, context) => {
  for (const [path, holds] of AGREEMENTS) {
    if (!holds(image)) context.addIssue({ code: 'custom', path });
  }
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

/**
 * The manifest of a blueprint, an app package that is tested before it is offered.
 *
 * The first group of fields is what a model reads: flat, without null, and a thing that does not apply is absent. The second group is for the composer and the installer. `blueprintListRow` and `blueprintShowView` are the only ways to a model, and they copy named fields of the first group.
 */

import { z } from 'zod';
import { checkBlueprint, checkSetup } from './checks.js';
import { examValues } from './exam.js';
import { blueprintTextSchema, CONTROL_CHARACTERS } from './text.js';

export * from './exam.js';
export type { BlueprintText, TextPart } from './text.js';

/** A line for people: no control characters, no space at either end. */
const line = (max: number) =>
  z
    .string()
    .min(1)
    .max(max, `This text has at most ${max} characters.`)
    .refine((text) => !CONTROL_CHARACTERS.test(text), 'A text is one line.')
    .refine((text) => text.trim() === text, 'A text starts and ends without a space.');

const sentence = line(160).refine(
  (text) => /[.!?]$/.test(text) && !/[.!?]\s/.test(text),
  'This is one sentence with a full stop at its end.'
);

const unique = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max, `At most ${max} entries are allowed.`)
    .refine((items) => new Set(items).size === items.length, 'An entry appears once.');

/** The name of a question, a password or a given value; it becomes part of a variable name. */
const valueId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,29}$/, 'A value name has small letters, digits and underscores.');

/** The name of a program or a step; a program name becomes part of a host name. */
const slug = z
  .string()
  .regex(/^[a-z](?:[a-z0-9-]{0,28}[a-z0-9])?$/, 'A name has small letters, digits and hyphens.')
  .refine(
    (name) => !name.includes('--') && !name.includes('-fork-'),
    'A name holds neither "--" nor "-fork-", which the router keeps for itself.'
  );

const port = z.int().min(1).max(65535);

const image = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._-]*(?::\d{1,5})?(?:\/[a-z0-9][a-z0-9._-]*)*(?::[A-Za-z0-9_][A-Za-z0-9._-]{0,127})?@sha256:[a-f0-9]{64}$/,
    'An image needs its digest, as in name:1.2@sha256:...'
  );

const SYSTEM_FOLDERS = /^\/(?:proc|sys|dev|run|var\/run)(?:\/|$)/;

/** A folder below /run may be lost, never /run itself. */
const scratchPath = z
  .string()
  .max(200)
  .regex(/^(?:\/[A-Za-z0-9._-]+){2,}$/, 'A folder that may be lost has two names at least.')
  .refine((path) => !/\/\.\.?(?:\/|$)/.test(path), 'A path in the container has no "." or "..".')
  .refine(
    (path) => !/^\/(?:proc|sys|dev)\//.test(path),
    'A system folder of the container stays as it is.'
  );

const containerPath = z
  .string()
  .max(200)
  .regex(/^(?:\/[A-Za-z0-9._-]+)+$/, 'A path in the container starts with / and has plain names.')
  .refine((path) => !/\/\.\.?(?:\/|$)/.test(path), 'A path in the container has no "." or "..".')
  .refine((path) => !SYSTEM_FOLDERS.test(path), 'A system folder of the container stays as it is.');

const settingName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,99}$/, 'A setting name has letters, digits and underscores.')
  .refine(
    (name) => !/^(?:SERVICE_IP6?|REDIACC_.*)$/.test(name),
    'This setting name belongs to the engine.'
  );

const askSchema = z.strictObject({
  id: valueId,
  label: line(120),
  choices: unique(line(60), 8).min(2).optional(),
  default: line(200).optional(),
  /** Only `true` exists: the value goes through a hidden input and never into the compose text. */
  secret: z.literal(true).optional(),
});

const portAnswer = z
  .string()
  .regex(/^[1-9]\d{0,4}\/(?:tcp|udp)$/, 'A port is written like 25565/tcp.')
  .refine((value) => Number.parseInt(value, 10) <= 65535, 'A port is at most 65535.');

const answersSchema = z.strictObject({
  image: z
    .string()
    .max(200)
    .regex(/^[a-z0-9][a-z0-9._/-]*$/, 'The answer image is a name without tag and digest.'),
  image_by: z.enum(examValues('image_by')),
  reach: z.enum(examValues('reach')),
  web_port: z.union([port, z.literal('none')]),
  ports: unique(portAnswer, 20),
  database: unique(z.enum(examValues('database')), 4)
    .min(1)
    .refine((all) => all.length === 1 || !all.includes('none'), '"none" stands alone.'),
  helpers: unique(z.enum(examValues('helpers')), 4),
  data: unique(containerPath, 10),
  first_admin: z.enum(examValues('first_admin')),
  signup_open: z.enum(examValues('signup_open')),
  public_address: z.enum(examValues('public_address')),
  memory: z.enum(examValues('memory')),
  accept_licence: z.enum(examValues('accept_licence')),
  buy_licence: z.enum(examValues('buy_licence')),
  needs_mail: z.enum(examValues('needs_mail')),
  extra_rights: z.enum(examValues('extra_rights')),
  needs_graphics_card: z.enum(examValues('needs_graphics_card')),
  names: z.partialRecord(z.enum(examValues('names')), settingName),
});

export const BLUEPRINT_KINDS = [
  'web',
  'web_with_database',
  'ports_only',
  'several_programs',
  'ordered_steps',
] as const;

/** What a model may read. */
const modelFields = {
  /** The word people say, such as "Nextcloud". */
  name: line(40).regex(/^[A-Za-z0-9][A-Za-z0-9 .-]*$/, 'A name has letters, digits and spaces.'),
  does: line(90),
  /** For the search only; no view shows it. */
  saidAs: unique(line(40), 8),
  kind: z.enum(BLUEPRINT_KINDS),
  needs: z.strictObject({
    memoryGb: z.number().positive(),
    diskGb: z.number().positive(),
    domain: z.enum(['none', 'useful', 'required']),
  }),
  /** Only what the person has to decide. */
  asks: z.array(askSchema).max(5, 'At most 5 questions are allowed.'),
  answers: answersSchema,
  /** Who the app is made for, and what a login in front of it breaks. Without it a login is proposed. */
  reach: z
    .strictObject({
      proposes: z.enum(['login', 'public', 'private', 'closed']),
      breaks: unique(z.enum(['phone apps', 'git', 'webhooks']), 3).optional(),
    })
    .optional(),
  notOffered: sentence.optional(),
};

const command = z.array(blueprintTextSchema).min(1).max(60);

/** A folder of the repository, `data/<folder>`, at the path `in` of the container. */
const keptFolder = z.strictObject({
  folder: slug,
  in: containerPath,
  /** User and group the program runs as, when it cannot take over the folder itself. */
  owner: z
    .string()
    .regex(/^\d{1,9}:\d{1,9}$/, 'An owner is written as numbers, like 1000:1000.')
    .optional(),
});

/** A fixed file of the blueprint, `files/<file>`, read-only at the path `in` of the container. */
const fixedFile = z.strictObject({
  file: z
    .string()
    .max(200)
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/,
      'A fixed file has a plain name inside the folder of the blueprint.'
    )
    .refine((file) => !/(?:^|\/)rediaccfile$/i.test(file), 'A fixed file is no Rediaccfile.'),
  in: containerPath,
});

const programFields = {
  id: slug,
  /** Programs named before this one that have to run first. */
  after: unique(slug, 10).optional(),
  env: z.record(settingName, blueprintTextSchema).optional(),
  user: z
    .string()
    .regex(/^\d{1,9}(?::\d{1,9})?$/, 'A user is written as numbers, like 1000:1000.')
    .optional(),
  kept: z.array(keptFolder).min(1).max(10).optional(),
  files: z.array(fixedFile).min(1).max(20).optional(),
  /** Folders whose content may be lost at any start, such as a cache of names. They lie in memory; everything else that a program writes outside its kept folders fails the test of an install. */
  scratch: unique(scratchPath, 10).optional(),
};

/** A program with an image of its own, or one that takes image, settings and folders from another program. */
const derivedFields = { image: image.optional(), sameAs: slug.optional() };

const databaseName = z
  .string()
  .regex(/^[a-z_][a-z0-9_]{0,31}$/, 'A database name has small letters, digits and underscores.');

const databaseFields = {
  id: slug,
  image,
  database: databaseName,
  user: databaseName,
  password: valueId,
};

export const blueprintBlockSchema = z.discriminatedUnion('use', [
  z.strictObject({
    use: z.literal('web'),
    ...programFields,
    image,
    command: command.optional(),
    port,
    public: z.literal(true).optional(),
  }),
  z.strictObject({
    use: z.literal('extra_port'),
    program: slug,
    port,
    protocol: z.enum(['tcp', 'udp']),
    public: z.literal(true).optional(),
  }),
  z.strictObject({
    use: z.literal('postgresql'),
    ...databaseFields,
    image: image.regex(/:\d+[^/]*@/, 'The image of PostgreSQL needs a tag with its version.'),
  }),
  z.strictObject({ use: z.literal('mariadb'), ...databaseFields, rootPassword: valueId }),
  z.strictObject({ use: z.literal('redis'), id: slug, image, password: valueId }),
  z.strictObject({
    use: z.literal('process'),
    ...programFields,
    ...derivedFields,
    command: command.optional(),
    /** The program is not started with the app; a step runs it once. */
    onlyForSteps: z.literal(true).optional(),
  }),
  z.strictObject({
    use: z.literal('timer'),
    ...programFields,
    ...derivedFields,
    everyMinutes: z.int().min(1).max(10080),
    command,
  }),
  z.strictObject({ use: z.literal('passwords'), ids: unique(valueId, 10).min(1) }),
  z
    .strictObject({
      use: z.literal('health'),
      program: slug,
      /** The time limit: a program that is not healthy by then has failed. */
      withinSeconds: z.int().min(10).max(1800),
      /** The web probe: a tool that the image holds, the port and the path. */
      with: z.enum(['curl', 'wget']).optional(),
      port: port.optional(),
      path: z
        .string()
        .max(200)
        .regex(/^\/[A-Za-z0-9._~/?=&%-]*$/, 'A web path starts with / and has plain characters.')
        .optional(),
      /** The other probe: a command in the container that ends with 0 when all is well. */
      command: command.optional(),
    })
    .refine(
      (h) => (h.command ? !h.with && !h.port && !h.path : Boolean(h.with && h.port && h.path)),
      'A health check has either a command, or a tool with a port and a path.'
    ),
]);

const stepSchema = z.union([
  z.strictObject({
    id: slug,
    program: slug,
    command,
    withinSeconds: z.int().min(1).max(1800),
  }),
  /** A step outside the machine or the repository; the installer knows it by this name. */
  z.strictObject({ id: slug, installer: slug }),
]);

const adminUser = blueprintTextSchema;

const firstAdminSchema = z.discriminatedUnion('how', [
  z.strictObject({
    how: z.literal('setting'),
    program: slug,
    user: adminUser,
    password: valueId,
  }),
  z.strictObject({ how: z.literal('step'), step: slug, user: adminUser, password: valueId }),
  z.strictObject({ how: z.literal('no_admin') }),
]);

/** What makes the app run: the composer reads this and nothing else of a manifest. */
const setupFields = {
  asks: modelFields.asks,
  blocks: z.array(blueprintBlockSchema).min(1).max(40),
  firstAdmin: firstAdminSchema,
  /** In this order after the start, each one once. */
  steps: z.array(stepSchema).min(1).max(20).optional(),
};

/** What a model never reads. */
const builderFields = {
  ...setupFields,
  /** Names of what the installer takes back after a failure, in this order. */
  undo: unique(slug, 10).min(1),
  /** The release and the day of the last live test; absent until there was one. */
  testedOn: z
    .strictObject({
      version: z.string().regex(/^\d+\.\d+\.\d+$/, 'A version is written like 5.0.0.'),
      date: z.iso.date(),
    })
    .optional(),
  /** How long an install takes, measured in that test; absent until it was. */
  takesMinutes: z.number().int().min(1).max(120).optional(),
};

export const blueprintSchema = z
  .strictObject({ ...modelFields, ...builderFields })
  .superRefine((blueprint, ctx) => {
    for (const message of checkBlueprint(blueprint)) ctx.addIssue({ code: 'custom', message });
  });

/**
 * The setup that code makes for an app outside the list. An image of a stranger can lack every tool for a health check, and
 * an app can have nothing to keep, so it needs neither; the page before the install says both. A package still needs them.
 */
export const appSetupSchema = z.strictObject(setupFields).superRefine((setup, ctx) => {
  for (const message of checkSetup(setup)) ctx.addIssue({ code: 'custom', message });
});

/** A manifest that passed the schema, its texts split into parts. */
type Blueprint = z.output<typeof blueprintSchema>;
/** A manifest as it stands in `blueprint.json`. */
type BlueprintSource = z.input<typeof blueprintSchema>;
type AppSetup = z.output<typeof appSetupSchema>;
type AppSetupSource = z.input<typeof appSetupSchema>;

export type { AppSetup, AppSetupSource, Blueprint, BlueprintSource };
export type BlueprintBlock = Blueprint['blocks'][number];
export type BlockOf<Use extends BlueprintBlock['use']> = Extract<BlueprintBlock, { use: Use }>;
export type BlueprintStep = NonNullable<Blueprint['steps']>[number];
export type BlueprintAsk = Blueprint['asks'][number];

export interface BlueprintListRow {
  name: string;
  does: string;
  needs: Blueprint['needs'];
}

export interface BlueprintShowView extends BlueprintListRow {
  asks: Blueprint['asks'];
  takesMinutes?: number;
  /** The command that comes next and the word it takes; absent when the app is not offered. */
  command?: string;
  app?: string;
  notOffered?: string;
}

/** One row of the list a model reads. */
export function blueprintListRow({ name, does, needs }: Blueprint): BlueprintListRow {
  return { name, does, needs };
}

/** The list a model reads: an app that is not offered is not in it. */
export function blueprintList(blueprints: readonly Blueprint[]): BlueprintListRow[] {
  return blueprints.filter((blueprint) => !blueprint.notOffered).map(blueprintListRow);
}

/** What a model reads about one blueprint. */
export function blueprintShowView(blueprint: Blueprint): BlueprintShowView {
  const { name, does, needs, asks, takesMinutes, notOffered } = blueprint;
  const view = { name, does, needs, asks };
  if (notOffered) return { ...view, notOffered };
  const next = { command: 'blueprint install', app: blueprintSlug(name) };
  return { ...view, ...(takesMinutes ? { takesMinutes } : {}), ...next };
}

/** The blueprint a word means: its name in any spelling, else a phrase of `saidAs` that only one has. */
export function findBlueprint(
  blueprints: readonly Blueprint[],
  word: string
): Blueprint | undefined {
  const letters = (text: string) => blueprintSlug(text).replaceAll('-', '');
  const wanted = letters(word);
  if (wanted === '') return undefined;
  const named = blueprints.filter((blueprint) => letters(blueprint.name) === wanted);
  if (named.length > 0) return named.length === 1 ? named[0] : undefined;
  const said = blueprints.filter((blueprint) =>
    blueprint.saidAs.some((phrase) => letters(phrase) === wanted)
  );
  return said.length === 1 ? said[0] : undefined;
}

/** The directory name of a blueprint: "Uptime Kuma" is `uptime-kuma`. */
export function blueprintSlug(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
}

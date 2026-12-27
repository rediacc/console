/** Turns a package and the answers of a person into the files of a repository. Nothing here reaches a machine. */

import type { BlueprintAsk } from '@rediacc/shared/blueprint';
import { EXPOSURE_STATES, type ExposureState } from '@rediacc/shared/exposure';
import { parse } from 'yaml';
import { z } from 'zod';
import type { ComposeService } from './blocks.js';
import type { CatalogueEntry } from './catalogue.js';
import { type ComposedBlueprint, type ComposeInput, composeBlueprint } from './compose.js';
import { settingsText } from './env-file.js';
import { BlueprintRefusal, type RefusalOptions, say } from './install-texts.js';
import { BlueprintComposeError } from './values.js';

/** The file that tells a later `publish` which app this is and what was answered. It holds no secret. */
export const RECORD_FILE = 'blueprint.json';

const recordSchema = z.strictObject({
  app: z.string().max(60),
  version: z.string().max(20).optional(),
  answers: z.record(z.string().max(30), z.string().max(200)),
  given: z.record(z.string().max(30), z.string().max(200)),
  /** Who may reach the app; absent when nobody has chosen. */
  reach: z.enum(EXPOSURE_STATES).optional(),
});
type InstallRecord = z.infer<typeof recordSchema>;

/** Reads the record of an installed app. It comes from the repository, so only text of the right form counts. */
export function readRecord(text: string): InstallRecord | undefined {
  try {
    return recordSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

/** One program of the composed file, as far as a start and its test look at it. */
export interface PlannedProgram {
  name: string;
  /** It runs only for a step and not with the app. */
  isIdle: boolean;
  hasCheck: boolean;
  startSeconds: number;
  /** Paths in the container that lie in the repository. */
  mounts: string[];
}

/** A health check without a start period counts from the first second, as in compose. */
const NO_START_PERIOD = '0';

export function programsOf(composeText: string): PlannedProgram[] {
  const { services } = parse(composeText) as { services: Record<string, ComposeService> };
  return Object.entries(services).map(([name, service]) => ({
    name,
    isIdle: service.profiles !== undefined,
    hasCheck: service.healthcheck !== undefined,
    startSeconds: Number.parseInt(service.healthcheck?.start_period ?? NO_START_PERIOD, 10),
    mounts: (service.volumes ?? []).map((volume) => volume.split(':')[1]),
  }));
}

/** The kept folders of an app, by their names in `data/`. */
export const keptFolders = ({ blueprint }: CatalogueEntry): string[] => [
  ...new Set(
    blueprint.blocks.flatMap((block) => {
      if (block.use === 'postgresql' || block.use === 'mariadb' || block.use === 'redis') {
        return [block.id];
      }
      return 'kept' in block ? (block.kept ?? []).map((kept) => kept.folder) : [];
    })
  ),
];

/** The composed app. A refusal names a question and never a value. */
export function composeApp({ blueprint }: CatalogueEntry, input: ComposeInput): ComposedBlueprint {
  try {
    return composeBlueprint(blueprint, input);
  } catch (error) {
    if (!(error instanceof BlueprintComposeError)) throw error;
    throw new BlueprintRefusal(
      'ANSWER_REFUSED',
      say('refused.ANSWER_REFUSED', { reason: error.message })
    );
  }
}

/** The files of the repository, all but the settings file. */
export function appFiles(
  app: CatalogueEntry,
  composed: ComposedBlueprint,
  input: Pick<ComposeInput, 'answers' | 'given'>,
  reach?: ExposureState
): Record<string, string> {
  const record: InstallRecord = {
    app: app.slug,
    ...(app.blueprint.testedOn ? { version: app.blueprint.testedOn.version } : {}),
    answers: { ...input.answers },
    given: { ...input.given },
    ...(reach ? { reach } : {}),
  };
  return {
    'docker-compose.yml': composed.compose,
    Rediaccfile: composed.rediaccfile,
    ...Object.fromEntries(composed.files.map((name) => [`files/${name}`, app.files[name]])),
    [RECORD_FILE]: `${JSON.stringify(record, null, 2)}\n`,
  };
}

const refuse = (code: string, message: string, options?: RefusalOptions): never => {
  throw new BlueprintRefusal(code, message, options);
};

/** Refuses answers to questions the app does not ask. An unknown name can be a mistyped value, so it is not repeated. */
function assertKnown(asks: readonly BlueprintAsk[], ids: string[]): void {
  if (ids.every((id) => asks.some((ask) => ask.id === id))) return;
  const known = asks.map((ask) => ask.id).join(', ');
  refuse(
    'ANSWER_UNKNOWN',
    known ? say('refused.ANSWER_UNKNOWN', { ids: known }) : say('refused.ANSWER_NONE')
  );
}

const missing = ({ id, label }: BlueprintAsk): never =>
  refuse('ANSWER_MISSING', say('refused.ANSWER_MISSING', { id, label }), {
    data: { question: id },
  });

/** The plain answers with the defaults filled in. */
export function plainAnswers(
  asks: readonly BlueprintAsk[],
  given: Readonly<Record<string, string>> = {}
): Record<string, string> {
  assertKnown(asks, Object.keys(given));
  const secret = asks.find((ask) => ask.secret && Object.hasOwn(given, ask.id));
  if (secret) {
    refuse('ANSWER_SECRET', say('refused.ANSWER_SECRET', { id: secret.id }), {
      data: { question: secret.id },
    });
  }
  const answers: Record<string, string> = {};
  for (const ask of asks.filter((one) => !one.secret)) {
    const value = Object.hasOwn(given, ask.id) ? given[ask.id] : ask.default;
    if (value === undefined || value === '') return missing(ask);
    if (ask.choices && !ask.choices.includes(value)) {
      const choices = ask.choices.join(', ');
      refuse('ANSWER_CHOICE', say('refused.ANSWER_CHOICE', { id: ask.id, choices }), {
        data: { question: ask.id },
      });
    }
    answers[ask.id] = value;
  }
  return answers;
}

/** The text of the settings file; empty when the app asks for no secret. */
export function secretSettings(
  asks: readonly BlueprintAsk[],
  composed: ComposedBlueprint,
  secrets: Readonly<Record<string, string>> = {}
): string {
  const hidden = asks.filter((ask) => ask.secret);
  assertKnown(hidden, Object.keys(secrets));
  return settingsText(
    hidden.map((ask) => {
      const target = composed.secrets.find((secret) => secret.ask === ask.id);
      if (!target || !Object.hasOwn(secrets, ask.id)) return missing(ask);
      return { ask: ask.id, label: ask.label, variable: target.variable, value: secrets[ask.id] };
    })
  );
}

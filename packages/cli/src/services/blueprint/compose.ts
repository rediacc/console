/**
 * The composer: a manifest and the answers of a person become one compose file and one Rediaccfile.
 *
 * It takes a manifest that the schema has accepted. The fields, labels, images and mounts that the blocks return are checked against a short list before anything is written, so a new block cannot ask for more rights by accident.
 */

import type { Blueprint, BlueprintStep } from '@rediacc/shared/blueprint';
import { stringify } from 'yaml';
import {
  type BlockContext,
  blockFragment,
  type ComposeService,
  type Fragment,
  type KeptFolder,
  PARK_LABEL,
} from './blocks.js';
import {
  composeRediaccfile,
  type InstallerStep,
  type MachineStep,
  STEP_MARKS,
} from './rediaccfile.js';
import {
  BlueprintComposeError,
  BlueprintValues,
  type ComposeInput,
  passwordVariable,
  secretVariable,
} from './values.js';

export type { ComposeInput } from './values.js';

/** The file in the repository that holds the passwords and the secret answers. */
export const PASSWORD_FILE = '.env';

export interface ComposedBlueprint {
  /** The text of `docker-compose.yml`. */
  compose: string;
  /** The text of `Rediaccfile`. */
  rediaccfile: string;
  /** Fixed files of the blueprint that belong into `files/` of the repository. */
  files: string[];
  /** Secret answers the installer writes into the password file before the first start. */
  secrets: { ask: string; variable: string }[];
  /** Who the first admin is, and which variable of the password file holds the password. */
  firstAdmin?: { user: string; variable: string };
  /** Steps the installer does itself. It leaves an empty file at `mark` and starts the app again. */
  installerSteps: (InstallerStep & { mark: string })[];
}

export interface JoinedFragments {
  services: Record<string, ComposeService>;
  folders: KeptFolder[];
  passwords: string[];
}

/** Every field a block may set. Rights, networks, devices and host services are not among them. */
const SERVICE_FIELDS: ReadonlySet<string> = new Set<keyof ComposeService>([
  'image',
  'entrypoint',
  'command',
  'user',
  'environment',
  'volumes',
  'tmpfs',
  'depends_on',
  'profiles',
  'restart',
  'stop_grace_period',
  'labels',
  'healthcheck',
]);

const PORT_LISTS: ReadonlySet<string> = new Set(['rediacc.tcp_ports', 'rediacc.udp_ports']);

/** The labels a block may set. renet writes the others itself, turns the service into a program of the host, or takes a routing rule that a fork cannot have. */
const LABELS: ReadonlySet<string> = new Set(['rediacc.service_port', PARK_LABEL, ...PORT_LISTS]);

const OWN_VOLUME =
  /^\.\/(?:data|files)(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)+:\/[A-Za-z0-9._/-]+(?::ro)?$/;
/** A small folder in memory, below another one and never a system folder as a whole. */
const OWN_TMPFS = /^(?!\/(?:proc|sys|dev)\/)(?:\/[A-Za-z0-9][A-Za-z0-9._-]*){2,}:size=\d{1,3}m$/;
const PINNED_IMAGE = /@sha256:[a-f0-9]{64}$/;

function refuse(service: string, what: string): never {
  throw new BlueprintComposeError(`The program "${service}" ${what}.`);
}

function mergeLabels(service: string, into: Record<string, string>, add: Record<string, string>) {
  for (const [label, value] of Object.entries(add)) {
    if (!(label in into)) into[label] = value;
    else if (PORT_LISTS.has(label)) into[label] = `${into[label]},${value}`;
    else refuse(service, `gets the label ${label} twice`);
  }
}

function mergeService(name: string, into: ComposeService, add: ComposeService): void {
  const { labels, ...fields } = add;
  for (const [field, value] of Object.entries(fields)) {
    if (field in into) refuse(name, `gets the field ${field} twice`);
    Object.assign(into, { [field]: value });
  }
  if (labels) {
    into.labels ??= {};
    mergeLabels(name, into.labels, labels);
  }
}

function checkService(name: string, service: ComposeService): void {
  const field = Object.keys(service).find((key) => !SERVICE_FIELDS.has(key));
  if (field) refuse(name, `may not set the field ${field}`);
  const label = Object.keys(service.labels ?? {}).find((key) => !LABELS.has(key));
  if (label) refuse(name, `may not set the label ${label}`);
  if (service.volumes?.some((volume) => !OWN_VOLUME.test(volume))) {
    refuse(name, 'uses a folder outside the repository');
  }
  if (service.tmpfs?.some((folder) => !OWN_TMPFS.test(folder))) {
    refuse(name, 'names a folder in memory that no block may name');
  }
  if (!PINNED_IMAGE.test(service.image ?? '')) refuse(name, 'needs an image with a digest');
}

/** Puts the pieces of all blocks together and refuses what no block may ask for. */
export function joinFragments(fragments: Fragment[]): JoinedFragments {
  const services: Record<string, ComposeService> = {};
  for (const fragment of fragments) {
    for (const [name, add] of Object.entries(fragment.services ?? {})) {
      services[name] ??= {};
      mergeService(name, services[name], add);
    }
  }
  for (const [name, service] of Object.entries(services)) checkService(name, service);
  return {
    services,
    folders: fragments.flatMap((fragment) => fragment.folders ?? []),
    passwords: fragments.flatMap((fragment) => fragment.passwords ?? []),
  };
}

/** Every text is in double quotes, so none is read as a number, a truth value or an anchor. */
const composeText = (services: Record<string, ComposeService>): string =>
  stringify(
    { services },
    { lineWidth: 0, defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' }
  );

/** Programs that report their health: those with a check, and the databases and caches, which bring their own. */
function healthyPrograms(blueprint: Blueprint): Set<string> {
  return new Set(
    blueprint.blocks.flatMap((block) => {
      if (block.use === 'health') return [block.program];
      return block.use === 'postgresql' || block.use === 'mariadb' || block.use === 'redis'
        ? [block.id]
        : [];
    })
  );
}

const secondsOf = (service: ComposeService): number =>
  service.healthcheck ? Number.parseInt(service.healthcheck.start_period, 10) : 0;

/** The longest chain is never longer than all time limits together. */
const startSeconds = (services: Record<string, ComposeService>): number =>
  Object.values(services).reduce((sum, service) => sum + secondsOf(service), 60);

function stepOf(
  step: BlueprintStep,
  services: Record<string, ComposeService>,
  values: BlueprintValues
): MachineStep | InstallerStep {
  if ('installer' in step) return step;
  return {
    id: step.id,
    service: step.program,
    words: values.words(step.program, step.command),
    withinSeconds: step.withinSeconds,
    once: services[step.program]?.profiles !== undefined,
  };
}

function firstAdminOf(blueprint: Blueprint, values: BlueprintValues) {
  const admin = blueprint.firstAdmin;
  if (admin.how === 'no_admin') return {};
  return {
    firstAdmin: { user: values.plain(admin.user), variable: passwordVariable(admin.password) },
  };
}

const fixedFiles = (blueprint: Blueprint): string[] => [
  ...new Set(
    blueprint.blocks.flatMap((block) =>
      'files' in block ? (block.files ?? []).map((file) => file.file) : []
    )
  ),
];

/** Makes the compose file and the Rediaccfile of an app. No output holds a password or a secret answer. */
export function composeBlueprint(
  blueprint: Blueprint,
  input: ComposeInput = {}
): ComposedBlueprint {
  const values = new BlueprintValues(blueprint, input);
  const ctx: BlockContext = { values, healthy: healthyPrograms(blueprint) };
  const joined = joinFragments(
    blueprint.blocks.map((block) => blockFragment(blueprint, block, ctx))
  );
  const { services, folders, passwords } = joined;
  const secrets = blueprint.asks
    .filter((ask) => ask.secret)
    .map((ask) => ({ ask: ask.id, variable: secretVariable(ask.id) }));
  const steps = (blueprint.steps ?? []).map((step) => stepOf(step, services, values));
  return {
    compose: composeText(services),
    rediaccfile: composeRediaccfile({
      folders,
      passwords,
      secrets: secrets.map((secret) => secret.variable),
      services: Object.keys(services).filter((name) => !services[name].profiles),
      resting: Object.keys(services).filter((name) => services[name].labels?.[PARK_LABEL]),
      steps,
      startSeconds: startSeconds(services),
    }),
    files: fixedFiles(blueprint),
    secrets,
    ...firstAdminOf(blueprint, values),
    installerSteps: steps
      .filter((step): step is InstallerStep => 'installer' in step)
      .map((step) => ({ ...step, mark: `${STEP_MARKS}/${step.id}` })),
  };
}

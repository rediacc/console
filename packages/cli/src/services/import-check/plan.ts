/** The prepared move of one app: the repository's size, a Rediaccfile, and the existing commands in order. Nothing here runs. */

import path from 'node:path';
import { getCommand } from '@rediacc/shared/cli-contract';
import { DEFAULTS } from '@rediacc/shared/config';
import { stringify } from 'yaml';
import { t } from '../../i18n/index.js';
import { shellQuote } from '../../utils/shell-quote.js';
import type { Copy } from './compose.js';
import type { AppReport, Plan, Step } from './types.js';

/** Where the source is, for the copy commands. */
export interface SourceAddress {
  /** `user@host`, or undefined for this computer. */
  ssh?: string;
  port?: number;
}

export interface PlanInput {
  repository: string;
  /** The machine the repository goes to, or undefined for a placeholder. */
  target?: string;
  source: SourceAddress;
  /** The project directory on the source; undefined for an app that has none. */
  projectDir?: string;
  /** A source tree already on this computer: uploaded from where it is, with no copy step. */
  localTree?: string;
  composeFile?: string;
  copies: Copy[];
  /** Copied paths that are single files; rsync takes those without a trailing slash. */
  files: Set<string>;
  secretFiles: { key: string; file: string }[];
  /** Containers to stop for the copy, in the order to stop them. */
  running: string[];
  dumps: string[];
  /** Variables the drafted compose file reads from a `.env` file. */
  variables: string[];
  compose: string | null;
  knownBytes: number;
  sizeComplete: boolean;
}

const GIB = 1024 ** 3;
const MIN_SIZE_GIB = 5;

/** Data and images with half as much again to grow, plus 2 GiB for Docker's own files; never under 5 GiB. */
export function recommendedSize(knownBytes: number): string {
  return `${Math.max(MIN_SIZE_GIB, Math.ceil((knownBytes * 1.5) / GIB) + 2)}G`;
}

/** The Rediaccfile of an app; `-f` only for a compose file outside the default names. */
export function draftRediaccfile(composeFile?: string): string {
  const file = composeFile === undefined ? '' : `-f ${shellQuote(composeFile)} `;
  return `#!/bin/bash

up() {
  renet compose -- ${file}up -d
}

down() {
  renet compose -- ${file}down
}
`;
}

/** An agent needs a human's opt-in where the contract guards the command; read from there, so the two cannot differ. */
function needsOptIn(command: string): boolean {
  const words = command.split(' ').slice(1);
  for (let n = Math.min(words.length, 4); n > 0; n -= 1) {
    const entry = getCommand(words.slice(0, n).join(' '));
    if (entry) return entry.grandGuard === true || entry.createsGrand !== undefined;
  }
  return false;
}

function step(
  code: string,
  where: Step['where'],
  command: string | null,
  params?: Record<string, string | number>
): Step {
  return {
    code,
    where,
    command,
    message: t(`commands.repo.importCheck.step.${code}`, params),
    changesSource: code === 'stop' || code === 'start',
    agentOptIn: command?.startsWith('rdc ') === true && needsOptIn(command),
  };
}

/** `rsync` from the source into the prepared directory; the copy belongs to the person who runs it. */
function copyCommand(source: SourceAddress, from: string, to: string): string {
  if (source.ssh === undefined) {
    return `sudo rsync -a --chown="$(id -u):$(id -g)" ${shellQuote(from)} ${shellQuote(to)}`;
  }
  const shell =
    source.port !== undefined && source.port !== DEFAULTS.SSH.PORT
      ? ` -e ${shellQuote(`ssh -p ${source.port}`)}`
      : '';
  return `rsync -a${shell} --rsync-path="sudo -n rsync" ${shellQuote(`${source.ssh}:${from}`)} ${shellQuote(to)}`;
}

const within = (dir: string, relative: string): string => `${dir}/${relative.replace(/^\.\//, '')}`;

function copySteps(input: PlanInput, dir: string): Step[] {
  const steps: Step[] = [];
  const targets = new Set(input.copies.map((c) => path.posix.dirname(c.to)));
  const parents = [dir, ...[...targets].map((p) => within(dir, p))].map(shellQuote);
  const copy = input.source.ssh === undefined ? 'copyLocal' : 'copy';
  steps.push(step('prepare', 'workstation', `mkdir -p ${parents.join(' ')}`));
  if (input.projectDir !== undefined) {
    steps.push(
      step(copy, 'workstation', copyCommand(input.source, `${input.projectDir}/`, `${dir}/`))
    );
  }
  for (const item of input.copies) {
    const slash = input.files.has(item.from) ? '' : '/';
    const to = `${within(dir, item.to)}${slash}`;
    steps.push(step(copy, 'workstation', copyCommand(input.source, `${item.from}${slash}`, to)));
  }
  return steps;
}

/** Stop, copy and start again on a source where the app runs; nothing for a tree that is already here. */
function sourceSteps(input: PlanInput, local: string): Step[] {
  if (input.localTree !== undefined) return [];
  const names = input.running.map(shellQuote).join(' ');
  const running = names !== '';
  return [
    ...(running ? [step('stop', 'source', `docker stop ${names}`)] : []),
    ...copySteps(input, local),
    ...(running ? [step('start', 'source', `docker start ${names}`)] : []),
    ...(input.dumps.length > 0
      ? [step('dump', 'source', null, { tools: input.dumps.join(', ') })]
      : []),
  ];
}

/** `repo secret set` with the value on standard input, from the copied file when it lies in the project. */
function secretStep(
  repository: string,
  local: string,
  secret: { key: string; file: string }
): Step {
  const inside = !secret.file.startsWith('/') && !secret.file.includes('..');
  const input = inside ? ` < ${shellQuote(within(local, secret.file))}` : '';
  const command = `rdc repo secret set ${repository} --key ${secret.key} --value - --mode file --current ""${input}`;
  return step('secret', 'workstation', command, { file: secret.file });
}

export function buildPlan(input: PlanInput): Plan {
  const { repository } = input;
  const local = input.localTree ?? `./${repository}`;
  const dir = shellQuote(local);
  const machine = input.target === undefined ? '<machine>' : shellQuote(input.target);
  const size = recommendedSize(input.knownBytes);
  const steps = sourceSteps(input, local);
  if (input.variables.length > 0) {
    steps.push(step('env', 'workstation', null, { dir: local, names: input.variables.join(', ') }));
  }
  steps.push(step('edit', 'workstation', null, { dir: local }));
  steps.push(
    step('create', 'workstation', `rdc repo create ${repository} -m ${machine} --size ${size}`)
  );
  steps.push(...input.secretFiles.map((s) => secretStep(repository, local, s)));
  const upload = `rdc repo sync upload ${repository} --local ${dir}`;
  steps.push(
    step('preview', 'workstation', `${upload} --dry-run`),
    step('upload', 'workstation', upload),
    step('ownership', 'workstation', `rdc repo admin ownership ${repository}`),
    step('up', 'workstation', `rdc repo up ${repository}`),
    step('verify', 'workstation', `rdc machine status ${machine} --containers`)
  );
  return {
    repository,
    size,
    sizeComplete: input.sizeComplete,
    rediaccfile: draftRediaccfile(input.composeFile),
    compose: input.compose,
    steps,
  };
}

/** Known bytes of an app's data and images, each path once, and whether every size was known. */
export function totalSize(
  app: Pick<AppReport, 'data' | 'images'>,
  projectBytes: number | null | undefined
): { bytes: number; complete: boolean } {
  const outside = new Map(
    app.data.filter((d) => !d.insideProject).map((d) => [d.source, d.sizeBytes])
  );
  const sizes = [...outside.values(), ...app.images.map((i) => i.sizeBytes)];
  if (projectBytes !== undefined) sizes.push(projectBytes);
  return {
    bytes: sizes.reduce<number>((sum, s) => sum + (s ?? 0), 0),
    complete: sizes.every((s) => s !== null),
  };
}

/** A compose file for plain containers, from names alone: every variable is `NAME: ${NAME}`. */
export const draftCompose = (services: Record<string, unknown>): string =>
  stringify({ services }, { lineWidth: 0 });

/**
 * Block 10: the one Rediaccfile of an app.
 *
 * It makes the folders and the passwords, starts the programs, and runs the ordered steps once each. A step leaves a mark in `data/.steps`, a folder that no container sees, so a restart, a fork or a restored backup does not run it again. The output of a step goes to a file with mode 0600, because a tool may print a password.
 */

import { shellQuote } from '../../utils/shell-quote.js';
import type { KeptFolder } from './blocks.js';

export interface MachineStep {
  id: string;
  service: string;
  words: string[];
  withinSeconds: number;
  /** The program does not run with the app, so the step starts it for this one command. */
  once: boolean;
}

export interface InstallerStep {
  id: string;
  installer: string;
}

export interface RediaccfileParts {
  folders: KeptFolder[];
  /** Names of the variables the machine makes passwords for. */
  passwords: string[];
  /** Names of the variables the installer has to write into `.env`. */
  secrets: string[];
  /** The programs that run with the app. */
  services: string[];
  /** Those among them that do not run in a copy. */
  resting: string[];
  steps: (MachineStep | InstallerStep)[];
  /** The time limits of all health checks together, with a minute to spare. */
  startSeconds: number;
}

export const STEP_MARKS = 'data/.steps';

/** The limit renet accepts for up(), in minutes. */
const MAX_UP_MINUTES = 60;
/** Time to pull the images. */
const PULL_MINUTES = 20;

const quoted = (words: string[]): string => words.map(shellQuote).join(' ');

const MAKE_PASSWORDS = `# Makes each password once and never prints one.
make_passwords() {
  local name value
  if [[ ! -e .env ]]; then
    (umask 077 && : > .env) || return 1
  fi
  chmod 600 .env || return 1
  for name in "$@"; do
    grep -q "^\${name}=." .env && continue
    value=$(openssl rand -hex 24)
    if [[ \${#value} -ne 48 ]]; then
      echo "The password \${name} could not be made." >&2
      return 1
    fi
    printf '%s=%s\\n' "$name" "$value" >> .env || return 1
  done
}`;

const CHECK_SECRETS = `# Stops the start while a secret answer is missing.
check_secrets() {
  local name
  for name in "$@"; do
    if ! grep -qs "^\${name}=." .env; then
      echo "The value \${name} is missing in the file .env." >&2
      return 1
    fi
  done
  chmod 600 .env
}`;

const SET_OWNER = `# Gives a folder to the user a program runs as.
set_owner() {
  local folder=$1 owner=$2 service=$3 target=$4
  [[ "$(stat -c '%u:%g' "$folder")" == "$owner" ]] && return 0
  renet compose -- run --rm -T --no-deps --user 0 --entrypoint chown "$service" -R "$owner" "$target"
}`;

const RUN_STEP = `# Runs a step once. Its output stays in a file, because a tool may print a password.
run_step() {
  local id=$1 seconds=$2
  shift 2
  [[ -e "${STEP_MARKS}/\${id}" ]] && return 0
  wait_until_healthy || return 1
  echo "The step \${id} runs."
  if ! (umask 077 && timeout "$seconds" "$@" < /dev/null > "${STEP_MARKS}/\${id}.log" 2>&1); then
    echo "The step \${id} failed. Its output is in ${STEP_MARKS}/\${id}.log." >&2
    return 1
  fi
  : > "${STEP_MARKS}/\${id}"
}`;

const INSTALLER_STEP = `# A step outside this machine. The installer does it, leaves the mark and calls up() again.
installer_step() {
  [[ -e "${STEP_MARKS}/$1" ]] && return 0
  echo "The step $1 waits for the installer."
  return 1
}`;

const waitUntilHealthy = (seconds: number): string => `wait_until_healthy() {
  renet compose -- up -d --wait --wait-timeout ${seconds}
}`;

const DOWN_AND_INFO = `down() {
  renet compose -- down
}

info() {
  renet compose -- ps
}`;

const health = (services: string[], resting: string[]): string => `health() {
  local services=(${quoted(services)}) resting=" ${resting.join(' ')} "
  local service state level=0
  for service in "\${services[@]}"; do
    state=$(docker ps --filter "label=rediacc.service_name=\${service}" --format '{{.Status}}')
    if [[ -z "$state" && "\${REDIACC_PARKED:-}" == 1 && "$resting" == *" \${service} "* ]]; then
      echo "\${service}: rests in this copy"
      continue
    fi
    case "$state" in
      *'(unhealthy)'*) level=2 ;;
      *'(health: starting)'*) [[ $level -eq 2 ]] || level=75 ;;
      Up*) continue ;;
      *) level=2 ;;
    esac
    echo "\${service}: \${state:-not running}"
  done
  return "$level"
}`;

function stepLine(step: MachineStep | InstallerStep): string {
  if ('installer' in step) return `installer_step ${shellQuote(step.id)} || return 0`;
  const call = step.once ? 'run --rm -T --no-deps' : 'exec -T';
  return `run_step ${shellQuote(step.id)} ${step.withinSeconds} renet compose -- ${call} ${quoted([step.service, ...step.words])} || return 1`;
}

const isOwned = (folder: KeptFolder): folder is KeptFolder & { owner: string } =>
  folder.owner !== undefined;

/** The lines of up(), in the order they run. */
function upLines(parts: RediaccfileParts): string[] {
  const folders = parts.folders.map((folder) => `data/${folder.folder}`);
  if (parts.steps.length > 0) folders.push(STEP_MARKS);
  return [
    ...(parts.secrets.length > 0 ? [`check_secrets ${quoted(parts.secrets)} || return 1`] : []),
    `mkdir -p ${quoted(folders)} || return 1`,
    ...(parts.passwords.length > 0
      ? [`make_passwords ${quoted(parts.passwords)} || return 1`]
      : []),
    ...parts.folders
      .filter(isOwned)
      .map(
        ({ folder, owner, service, in: target }) =>
          `set_owner ${quoted([`data/${folder}`, owner, service, target])} || return 1`
      ),
    `renet compose -- up -d${parts.steps.length > 0 ? ' || return 1' : ''}`,
    ...parts.steps.map(stepLine),
  ];
}

function upMinutes(parts: RediaccfileParts): number {
  const steps = parts.steps.reduce(
    (sum, step) => sum + ('withinSeconds' in step ? step.withinSeconds : 0),
    0
  );
  return Math.min(MAX_UP_MINUTES, PULL_MINUTES + Math.ceil((parts.startSeconds + steps) / 60));
}

/** The text of the Rediaccfile. It holds only the functions the app needs. */
export function composeRediaccfile(parts: RediaccfileParts): string {
  const functions = [
    ...(parts.secrets.length > 0 ? [CHECK_SECRETS] : []),
    ...(parts.passwords.length > 0 ? [MAKE_PASSWORDS] : []),
    ...(parts.folders.some(isOwned) ? [SET_OWNER] : []),
    ...(parts.steps.some((step) => 'service' in step)
      ? [waitUntilHealthy(parts.startSeconds), RUN_STEP]
      : []),
    ...(parts.steps.some((step) => 'installer' in step) ? [INSTALLER_STEP] : []),
    `up() {\n${upLines(parts)
      .map((entry) => `  ${entry}`)
      .join('\n')}\n}`,
    DOWN_AND_INFO,
    health(parts.services, parts.resting),
  ];
  return `#!/bin/bash
# rediacc:timeout up=${upMinutes(parts)}m

${functions.join('\n\n')}
`;
}

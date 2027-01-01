/**
 * The one decision whether usage data may leave (operator, 2026-12-23: devices ask first).
 *
 * On a device of a customer the answer is no until its user said yes, in the question at setup or with
 * `rdc telemetry on`. The CLI, the profiler, the child processes and what renet is handed all ask here. Off wins from
 * every side: the environment (`REDIACC_TELEMETRY_DISABLED=1`, any `CI`) can switch off and never on. renet on a server
 * needs the yes of the organization on top (otlp-credentials.ts `agentTelemetry`).
 *
 * The container of the hosted console runs on Rediacc's own systems, so no device is read and nobody is asked there; the
 * Telemetry Policy says what it records.
 *
 * The answer is a file of its own beside the configs: it belongs to the device, not to one config, so it is in no config
 * document and is never synced. It has no `.json` name, because every other `.json` file there is a config. One line:
 * `on|off <version of the question> <time> <language>`.
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';

const SWITCH_FILE = 'telemetry';
const DISABLED_ENV = 'REDIACC_TELEMETRY_DISABLED';

/**
 * The version of the question (the `cliUsage...` texts under `legal.consent` of the website catalogs). A yes holds only for the words it was given to:
 * whoever changes what is sent or what the question says sets a new version, and every device is asked again.
 */
export const TELEMETRY_QUESTION_VERSION = '2026-12-23';

type TelemetrySetting = 'on' | 'off' | 'unset' | 'outdated' | 'unreadable';

interface TelemetryAnswer {
  setting: TelemetrySetting;
  /** The version of the question, and when it was answered; absent without an answer. */
  version?: string;
  answeredAt?: string;
}

export interface TelemetryState extends TelemetryAnswer {
  enabled: boolean;
  /** What decided. */
  reason: 'environment' | 'ci' | 'hosted' | 'setting' | 'unanswered' | 'outdated' | 'unreadable';
}

export function telemetrySwitchPath(): string {
  return join(getConfigDir(), SWITCH_FILE);
}

const ANSWER = /^(on|off) (\d{4}-\d{2}-\d{2}) (\S+) (\S+)$/;

/** Only an absent file means "never answered". A file that cannot be read or holds anything else counts as off. */
function readTelemetryAnswer(): TelemetryAnswer {
  let text: string;
  try {
    text = readFileSync(telemetrySwitchPath(), 'utf8').trim();
  } catch (error) {
    return {
      setting: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'unset' : 'unreadable',
    };
  }
  const match = ANSWER.exec(text);
  if (!match) return { setting: 'unreadable' };
  const [, choice, version, answeredAt] = match;
  const answer = { version, answeredAt };
  if (choice === 'off') return { setting: 'off', ...answer };
  return { setting: version === TELEMETRY_QUESTION_VERSION ? 'on' : 'outdated', ...answer };
}

/** Store the answer for this device. Replaced in one step, so a reader never meets a half-written file. */
export function writeTelemetryAnswer(choice: 'on' | 'off', locale = 'en', now = new Date()): void {
  const path = telemetrySwitchPath();
  const staged = `${path}.${process.pid}.tmp`;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(
      staged,
      `${choice} ${TELEMETRY_QUESTION_VERSION} ${now.toISOString()} ${locale}\n`,
      { mode: 0o644 }
    );
    renameSync(staged, path);
  } catch (error) {
    rmSync(staged, { force: true });
    throw error;
  }
}

let ownContainer = false;

/** Names this process as the container of the hosted console, on Rediacc's own systems (container-telemetry.ts). */
export function setOwnContainer(value: boolean): void {
  ownContainer = value;
}

export function isOwnContainer(): boolean {
  return ownContainer;
}

export function telemetryState(): TelemetryState {
  const answer = readTelemetryAnswer();
  const because = (enabled: boolean, reason: TelemetryState['reason']) => ({
    enabled,
    reason,
    ...answer,
  });
  if (process.env[DISABLED_ENV] === '1') return because(false, 'environment');
  if (process.env.CI) return because(false, 'ci');
  if (ownContainer) return because(true, 'hosted');
  switch (answer.setting) {
    case 'on':
      return because(true, 'setting');
    case 'off':
      return because(false, 'setting');
    case 'unset':
      return because(false, 'unanswered');
    default:
      return because(false, answer.setting);
  }
}

export function isTelemetryDisabled(): boolean {
  return !telemetryState().enabled;
}

/**
 * Whether the device was switched off, also after this process started. The environment is left out: it cannot change
 * under a running process, and `initialize()` has already asked it.
 */
export function deviceSwitchedOff(): boolean {
  return !ownContainer && readTelemetryAnswer().setting !== 'on';
}

/** The variable a child process on this device gets when usage data is off, so it decides the same. */
export function childTelemetryEnv(): Record<string, string> {
  return isTelemetryDisabled() ? { [DISABLED_ENV]: '1' } : {};
}

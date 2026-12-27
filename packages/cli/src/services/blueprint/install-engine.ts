/**
 * What the engine takes and answers for an install: `repository_install` and `repository_install_status`.
 *
 * WRITTEN BY HAND after the engine's own definition (renet cmd/renet/repository_install.go and pkg/installs/plan.go), and only until the generated contract (@rediacc/shared/renet-contract) has both functions. Their access stands in DELETED_FUNCTIONS (../repo/deleted-contract.ts), whose test goes red at that time.
 */

import { z } from 'zod';
import { stripRelayPrefix } from '../executor/output-lines.js';
import type { PlannedProgram } from './install-plan.js';

export const INSTALL = 'repository_install';
export const INSTALL_STATUS = 'repository_install_status';

/** The only form of a plan that there is. */
const PLAN_VERSION = 1;

/** What is known of the disk of the app. Only `gone` is certain that nothing of it is left. */
const DISKS = ['gone', 'there', 'unknown'] as const;
export type AppDisk = (typeof DISKS)[number];
const disk = z.enum(DISKS).catch('unknown');

/** The plan as the engine reads it. It refuses a field that it does not know. */
export const planText = (
  files: Readonly<Record<string, string>>,
  programs: readonly PlannedProgram[],
  kept: readonly string[]
): string =>
  JSON.stringify({
    version: PLAN_VERSION,
    files,
    programs: programs.map(({ name, mounts, startSeconds, hasCheck, isIdle }) => ({
      name,
      mounts,
      start_seconds: startSeconds,
      has_check: hasCheck,
      idle: isIdle,
    })),
    kept,
  });

interface InstallCall {
  repo: string;
  /** The GUID of the copy that the engine tests and removes again. */
  copyGuid: string;
  sizeGb: number;
  plan: string;
  /** The text of the settings file. It is a secret: it travels in the sealed input of the job, and nowhere else. */
  settings: string;
}

export const installParams = ({ repo, copyGuid, sizeGb, plan, settings }: InstallCall) => ({
  repository: repo,
  size: `${sizeGb}G`,
  copy_guid: copyGuid,
  // The app gets its own number the same way, from the directive of the start (requestNetworkIdAuto).
  copy_network_id: 'auto',
  plan,
  ...(settings === '' ? {} : { settings }),
});

const installedAnswer = z.object({
  installed: z.literal(true),
  held: z.boolean(),
  /** Services of the machine that belong to no app. An older engine leaves it out, and so does a machine without any. */
  unowned_units: z.number().int().nonnegative().catch(0).default(0),
});

const failedAnswer = z.object({
  code: z.string().regex(/^(?:install_[a-z_]{1,40}|LICENSE_REQUIRED)$/),
  /** The file on the machine in which root reads what the app has said. */
  output: z
    .string()
    .regex(/^\/[\w./-]{1,256}$/)
    .optional()
    .catch(undefined),
  app_disk: disk.default('unknown'),
});

const statusAnswer = z.object({ app_disk: disk });

/** The last line of the texts that is an answer of this form. */
function lastAnswer<Schema extends z.ZodType>(
  schema: Schema,
  texts: readonly (string | undefined)[]
): z.infer<Schema> | undefined {
  const lines = texts.flatMap((text) => (text ?? '').split('\n')).reverse();
  for (const line of lines) {
    const text = stripRelayPrefix(line).trim();
    if (!text.startsWith('{')) continue;
    try {
      const { success, data } = schema.safeParse(JSON.parse(text));
      if (success) return data;
    } catch {
      // Not a whole line of JSON.
    }
  }
  return undefined;
}

export function installedIn(
  stdout: string | undefined
): { held: boolean; unownedUnits: number } | undefined {
  const answer = lastAnswer(installedAnswer, [stdout]);
  return answer && { held: answer.held, unownedUnits: answer.unowned_units };
}

interface InstallFailure {
  code: string;
  output?: string;
  disk: AppDisk;
}

/** The answer of an install that failed. Its message and the part of the app that it names are left out: the sentences for a person are those of rdc. */
export function failureIn(...texts: (string | undefined)[]): InstallFailure | undefined {
  const answer = lastAnswer(failedAnswer, texts);
  if (!answer) return undefined;
  const { code, output, app_disk } = answer;
  return { code, ...(output ? { output } : {}), disk: app_disk };
}

const NOT_KNOWN: AppDisk = 'unknown';

export const diskIn = (stdout: string | undefined): AppDisk =>
  lastAnswer(statusAnswer, [stdout])?.app_disk ?? NOT_KNOWN;

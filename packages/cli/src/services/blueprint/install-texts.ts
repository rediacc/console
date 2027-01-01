/**
 * The sentences of the blueprint commands, and the refusal that carries one.
 *
 * They stand under `commands.blueprint` in locales/en/cli.json. A sentence takes names of a repository, a machine or a question, and numbers; never a value of an answer, the output of a program or a part of a package.
 */

import type { ExposureState } from '@rediacc/shared/exposure';
import { t } from '../../i18n/index.js';
import type english from '../../i18n/locales/en/cli.json';
import { type ErrorCode, errorToExitCode } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';

/** The names of all texts below a part of the catalog, joined by dots; without a part, those of the blueprint commands. */
export type TextKey<Part = (typeof english)['commands']['blueprint']> = {
  [Key in keyof Part & string]: Part[Key] extends string ? Key : `${Key}.${TextKey<Part[Key]>}`;
}[keyof Part & string];

/** One sentence with its names filled in. */
export const say = (key: TextKey, params: Readonly<Record<string, string | number>> = {}): string =>
  t(`commands.blueprint.${key}`, params);

/** Why an app with another choice stays closed. */
export const NOT_PUBLIC: Readonly<Record<Exclude<ExposureState, 'public'>, TextKey>> = {
  login: 'refused.REACH_LOGIN',
  private: 'refused.REACH_PRIVATE',
  closed: 'refused.REACH_CLOSED',
};

export interface RefusalOptions {
  /** The class of the error, for the exit code. */
  as?: ErrorCode;
  details?: string[];
  data?: Record<string, unknown>;
  next?: { key: TextKey; run: string };
}

/** A refusal or a failure of a blueprint command: a code, fixed sentences and what comes next. */
export class BlueprintRefusal extends CliExitError {
  constructor(code: string, message: string, options: RefusalOptions = {}) {
    const { as = 'VALIDATION_ERROR', details, data, next } = options;
    super(`BLUEPRINT_${code}`, message, {
      exitCode: errorToExitCode(as),
      retryable: false,
      ...(details && details.length > 0 ? { details } : {}),
      ...(data ? { data } : {}),
      ...(next
        ? {
            next: {
              summary: say(next.key),
              options: [{ description: say(next.key), run: next.run }],
            },
          }
        : {}),
    });
    this.name = 'BlueprintRefusal';
  }
}

/** The code a failed call names, such as `LICENSE_REQUIRED`; anything that is not plainly a code stays out. */
export function causeCode(error: unknown): string | undefined {
  const { errorCode, code } = (error ?? {}) as { errorCode?: unknown; code?: unknown };
  return [errorCode, code].find(
    (value): value is string => typeof value === 'string' && /^[A-Z][A-Z0-9_]{2,59}$/.test(value)
  );
}

const CERTIFICATE_CAUSES = [
  'CERT_NAME_ELSEWHERE',
  'CERT_LIMIT',
  'CERT_NO_ANSWER',
  'CERT_DNS_TOKEN',
  'CERT_HOST_TAKEN',
  'CERT_HOST_NOT_OWN',
  'CERT_DNS_SLOW',
  'CERT_BUSY',
  'CERT_UNKNOWN',
] as const;

/** Why no certificate came, in one sentence, and that nothing orders it again by itself. Empty for any other failure. */
export function certificateCause(error: unknown): string[] {
  const code = causeCode(error);
  const cause = CERTIFICATE_CAUSES.find((one) => one === code);
  if (!cause) return [];
  const { retryAfter } = error as { retryAfter?: string };
  return [
    say(`publish.${cause}`),
    ...(retryAfter ? [say('publish.nextOrder', { time: retryAfter })] : []),
    say('publish.tryAgain'),
  ];
}

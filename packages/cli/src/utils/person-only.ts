/**
 * The refusal of what only a person at a terminal may do. It is no missing right and no fault, so it names neither an admin nor
 * the report of a fault: a person runs the command in a terminal of their own, and every such refusal ends with that.
 */

import { t } from '../i18n/index.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError, type CliExitErrorOptions } from './cli-exit-error.js';

type PersonOnlyOptions = Omit<CliExitErrorOptions, 'guidance' | 'forPerson'> & {
  /** PERMISSION_DENIED unless the refusal has a code of its own. */
  code?: string;
};

export function personOnly(message: string, options: PersonOnlyOptions = {}): CliExitError {
  const { code = ERROR_CODES.PERMISSION_DENIED, ...rest } = options;
  return new CliExitError(code, message, {
    ...rest,
    guidance: t('errors.personRuns'),
    forPerson: true,
  });
}

/** The same for a value or an option that only a person may give, with the code and the exit code of a wrong argument. */
export const personOnlyValue = (message: string): CliExitError =>
  personOnly(message, { code: ERROR_CODES.VALIDATION_ERROR });

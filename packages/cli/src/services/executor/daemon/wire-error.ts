/**
 * An error on its way from the executor daemon to the command. The command acts on the class of a refusal, its code, its exit code
 * and its next step, and shows them, so all of it goes over the socket. Of an error that is no refusal the message goes.
 */

import type { JobOverlap } from '@rediacc/shared/cli-contract/wire';
import type { NextAction } from '../../../types/errors.js';
import { CliExitError } from '../../../utils/cli-exit-error.js';
import { ValidationError } from '../../../utils/errors.js';
import type { PreconditionRefusal } from '../job-client.js';
import { JobPreconditionRefusedError } from '../job-refusals.js';

interface WireRefusal {
  code: string;
  exitCode: number;
  details?: string[];
  next?: NextAction;
  retryable?: boolean;
  guidance?: string;
  forPerson?: boolean;
  data?: Record<string, unknown>;
  /** The other jobs, of a start that met one. */
  overlaps?: JobOverlap[];
  /** What the vault of the call had expected, and the machine did not have. */
  precondition?: PreconditionRefusal;
}

export interface WireError {
  message: string;
  isValidation?: true;
  refusal?: WireRefusal;
}

export function errorToWire(error: unknown): WireError {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof ValidationError) return { message, isValidation: true };
  if (!(error instanceof CliExitError)) return { message };
  const { code, exitCode, details, next, retryable, guidance, forPerson, data } = error;
  const { overlaps } = error as { overlaps?: JobOverlap[] };
  const precondition = error instanceof JobPreconditionRefusedError ? error.refusal : undefined;
  const refusal = { code, exitCode, details, next, retryable, guidance, forPerson, data };
  return { message, refusal: { ...refusal, overlaps, precondition } };
}

export function errorFromWire({ message, isValidation, refusal }: WireError): Error {
  if (isValidation) return new ValidationError(message);
  if (!refusal) return new Error(message);
  const { code, overlaps, precondition, ...options } = refusal;
  if (precondition)
    return new JobPreconditionRefusedError(precondition, precondition.machine ?? '');
  const error = new CliExitError(code, message, options);
  return overlaps ? Object.assign(error, { overlaps }) : error;
}

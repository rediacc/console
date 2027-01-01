import { scrubText } from '../feedback/scrub.js';

const MAX_STACK_LENGTH = 1000;

/**
 * Convert an error to telemetry attributes. The message and the stack pass `clean` first: an error
 * repeats what it failed on. The stack is cut after cleaning, because a cut can split a secret so that
 * its shape is no longer recognised.
 */
export function errorToAttributes(
  error: unknown,
  clean: (text: string) => string = scrubText
): Record<string, string> {
  if (error instanceof Error) {
    return {
      'error.type': error.constructor.name,
      'error.message': clean(error.message),
      'error.stack': clean(error.stack ?? '').slice(0, MAX_STACK_LENGTH),
    };
  }
  return {
    'error.type': 'Unknown',
    'error.message': clean(String(error)),
    'error.stack': '',
  };
}

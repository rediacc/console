import { t } from '../i18n/index.js';
import { ValidationError } from './errors.js';

/**
 * No command takes `--checkpoint` in this version: a memory that was saved is older than the disk, and what the app writes in
 * between could be lost. Refused before a machine is asked. The option of that name of the Hub is another feature.
 */
export function assertNoCheckpoint(checkpoint: unknown): void {
  if (checkpoint) throw new ValidationError(t('errors.checkpointNotAccepted'));
}

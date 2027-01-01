/** An app goes to another server only. A second name of its own server has the disk already. */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isSameServer, serverOf } from '../services/config/same-server.js';
import { ValidationError } from '../utils/errors.js';

/** Refuse a target that is the server of the app itself. Called before anything is sent. */
export async function assertOtherServer(name: string, from: string, to: string): Promise<void> {
  const config = await configService.getCurrent();
  if (!isSameServer(serverOf(config, from), serverOf(config, to))) return;
  const key = from === to ? 'errors.targetHasIt' : 'errors.targetIsSecondName';
  throw new ValidationError(t(key, { name, from, to }));
}

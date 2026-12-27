/** A served run can hold a config without its apps. What it then did not look at is said, so that nobody takes the answer for the whole. */

import { leafPointer } from '@rediacc/shared/config-crypto';
import { t } from '../../i18n/index.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';
import { sliceRecorderOf } from './sliced-config.js';

/** Whether this run was given no app, and nothing that says that the config has none. */
export function isWithoutApps(): boolean {
  const config = currentRequestContext()?.config?.config;
  if (!config || Object.keys(config.resources?.repositories ?? {}).length > 0) return false;
  return !sliceRecorderOf(config)?.pointers.has(leafPointer('repositories'));
}

type About = { machine: string };

/** What each command leaves out for want of the apps. */
const LEFT_OUT = {
  backupStatus: (about: About) => t('errors.withoutApps.backupStatus', about),
  machineSetup: (about: About) => t('errors.withoutApps.machineSetup', about),
  planRefresh: (about: About) => t('errors.withoutApps.planRefresh', about),
};

/** Say what `command` leaves out for want of the apps. Said before the answer is printed, so that it stands in the data as well. */
export function warnWithoutApps(command: keyof typeof LEFT_OUT, machine: string): void {
  if (isWithoutApps()) outputService.warn(LEFT_OUT[command]({ machine }));
}

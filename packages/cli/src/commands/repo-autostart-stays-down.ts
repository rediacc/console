/**
 * Behind everything that switches autostart on (`repo admin autostart enable`, `repo migrate`, `repo undelete`): the apps that the machine
 * will not start by itself although autostart is on. The machine says which they are. It is a warning and no failure, because autostart is on.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { coverage } from '../services/core/outside-names.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';
import { listAllDatastores, listDatastore, NEEDS_SECRETS } from './repo-autostart-list.js';

interface OneApp {
  guid: string;
  /** Read from the config when it is not given. */
  name?: string;
  datastore?: string;
}

/** The apps of one datastore, or with no app named those of every datastore of the machine. */
async function listedFor(machine: string, app?: OneApp) {
  if (app === undefined) return listAllDatastores(machine);
  const entries = await listDatastore(machine, app.datastore);
  return { repositories: entries.filter(({ name }) => name === app.guid), unread: [] };
}

function stayDownText(guid: string, name: string): string {
  // An app that this config does not have cannot be started from it.
  if (name === guid) return t('commands.repo.admin.autostart.enable.staysDownElsewhere', { name });
  const command = `rdc repo up ${name}`;
  return t('commands.repo.admin.autostart.enable.staysDown', { name, command });
}

/** Of one app, or with none named of every app of the machine. Never throws. */
export async function sayWhatStaysDown(machine: string, app?: OneApp): Promise<void> {
  const unknown = (reason: string) =>
    outputService.warn(t('commands.repo.admin.autostart.enable.staysDownUnknown', { reason }));
  try {
    const { repositories, unread } = await listedFor(machine, app);
    const resolve = createGuidResolver(await loadGuidMap());
    const isCovered = coverage();
    const left = repositories.filter(
      ({ name, state }) => state === NEEDS_SECRETS && isCovered(name)
    );
    for (const { name } of left) outputService.warn(stayDownText(name, app?.name ?? resolve(name)));
    for (const { reason } of unread) unknown(reason);
  } catch (error) {
    unknown(error instanceof Error ? error.message : String(error));
  }
}

bindStepHandler('warnWhatStaysDown', ({ params }) => {
  const text = (value: unknown) => (value === undefined ? undefined : String(value));
  const guid = text(params.guid);
  const app = guid === undefined ? undefined : { guid, datastore: text(params.datastore) };
  return sayWhatStaysDown(String(params.machine), app);
});

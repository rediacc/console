/**
 * The license of an app without encryption names its folder, and a merge, a promote, a pull or a push can put another folder in its
 * place. The machine says so in its answer, and the license is issued again before anything starts the app. An older renet says nothing.
 */

import { t } from '../i18n/index.js';
import { refreshRepoLicenseIdentity } from '../services/account/license.js';
import { DEFAULT_DATASTORE, scanRemoteRepoLicenses } from '../services/account/license-machine.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import { machineConnections } from '../services/machine/machine-connection.js';

interface Answer {
  /** A merge says `true` of its app, a promote names those of the two that need it. */
  licence_outdated?: unknown;
  pull_result?: { licenceOutdated?: unknown } | null;
  push_result?: { licenceOutdated?: unknown } | null;
}

/** Every object that the output has, on a line of its own or over several lines. */
function answersIn(output: string): Answer[] {
  const read = (text: string): Answer[] => {
    try {
      const value = parseCapturedJson<Answer | null>(text);
      return value !== null && typeof value === 'object' ? [value] : [];
    } catch {
      return []; // a log line, or a part of an object
    }
  };
  return [...output.split('\n'), output].flatMap(read);
}

/** The apps that need a new license: `guid` for an answer about one app. */
export function outdatedIn(output: string | undefined, guid: string | undefined): string[] {
  const said = answersIn(output ?? '')
    .flatMap((answer) => [
      answer.licence_outdated,
      answer.pull_result?.licenceOutdated,
      answer.push_result?.licenceOutdated,
    ])
    .flatMap((word) => {
      if (word === true) return [guid];
      return Array.isArray(word) ? (word as unknown[]) : [];
    });
  return [...new Set(said.filter((one) => typeof one === 'string'))];
}

/**
 * Issue the license of `guid` on `machine` again. An app that has none there gets none: a copy that nobody has started would
 * make the machine count, and its first start asks for one anyway.
 */
async function issueAgain(machine: string, guid: string): Promise<void> {
  const lease = await machineConnections.acquire(machine);
  try {
    const scanned = await scanRemoteRepoLicenses(
      machine,
      lease.machine.datastore ?? DEFAULT_DATASTORE
    );
    const held = scanned.filter(
      (one) =>
        one.repositoryGuid === guid &&
        (one.currentHardExpiresAt ?? one.currentRefreshRecommendedAt) !== undefined
    );
    const known = (await configService.listRepositories()).find(
      ({ config }) => config.repositoryGuid === guid
    );
    const grandGuid = known?.config.grandGuid ?? guid;
    for (const { datastoreId, datastorePath } of held) {
      const issued = await refreshRepoLicenseIdentity(
        machine,
        lease.machine,
        lease.sshPrivateKey,
        {
          repositoryGuid: guid,
          grandGuid,
          kind: grandGuid === guid ? 'grand' : 'fork',
          datastoreId,
          datastoreMount: datastorePath,
        },
        undefined,
        lease.sftp
      );
      if (!issued) throw new Error(t('errors.subscription.activationFailed'));
    }
  } finally {
    lease.release();
  }
}

bindStepHandler('renewOutdatedLicence', async ({ machine, params, output }) => {
  const on = typeof params.target === 'string' ? params.target : machine;
  const guid = typeof params.guid === 'string' ? params.guid : undefined;
  // What was asked for is done, so a license that cannot be issued is named with its command and fails nothing.
  for (const one of outdatedIn(output, guid)) {
    try {
      await issueAgain(on, one);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      outputService.warn(t('warnings.licenseIdentityRefreshFailed', { machine: on, reason }));
    }
  }
});

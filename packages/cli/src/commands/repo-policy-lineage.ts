import { repoLineageOf } from '@rediacc/shared/policy';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isMadeByFork } from '../services/config/grand-tag.js';
import { currentRequestContext, yesGiven } from '../services/core/request-context.js';
import { exactRef, promoteCommand } from '../services/repo/exact-ref.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { ValidationError } from '../utils/errors.js';
import { personOnlyValue } from '../utils/person-only.js';
import { askConfirm } from '../utils/prompt.js';
import { VERSION } from '../version.js';

/** The repository a single-repo policy ref names: what the limit functions and the agent guard need. */
export interface PolicyRepo {
  name: string;
  repoKey: string;
  /** A fork's grandGuid is another repository's guid; a grand repository has none of its own to differ from. */
  grand: boolean;
  guid: string;
  /** The repository it carries the lineage of; absent on a grand. */
  grandGuid?: string;
  /** `repo fork` made it, which proves it. */
  madeByFork: boolean;
  /** Certainly a fork, by proof or by a person's word. */
  knownFork: boolean;
}

/**
 * The resolved policy target: the execution machine plus the renet scope param.
 *
 * There is deliberately NO kubeCluster here. Size policy (auto-grow / auto-trim)
 * is a property of the VOLUME in a datastore, not of a container runtime: there is
 * no kubectl in this path, so there is nothing for a KUBECONFIG to do. The derived
 * machine is already the datastore's attach host, which is exactly where the policy
 * must be applied, for either runtime.
 */
export interface PolicyTarget {
  machineName: string;
  /** Recorded datastore mount for a single-repo ref; undefined machine-wide (#74). */
  datastore?: string;
  /** `{ name: <guid> }` for a single-repo ref, `{}` for the machine-wide form. */
  params: Record<string, unknown>;
  /** The repository of a single-repo ref; undefined machine-wide. */
  repo?: PolicyRepo;
}

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The name of the repository a GUID belongs to in this config; any other ref as it is. */
export async function refOfGuid(ref: string): Promise<string> {
  if (!GUID.test(ref)) return ref;
  const repos = await configService.listRepositories();
  return repos.find((r) => r.config.repositoryGuid === ref)?.name ?? ref;
}

/**
 * State what the repository is, when `--lineage` says it or the config is sure of it: a record `repo fork` made. That
 * is proof and needs nobody. Everything else is a person's statement ({@link isPersonAtTerminal}): `fork` cuts the
 * network and stops the mailers, `original` opens the one and lets the others run. Only a record that carries a lineage
 * without having been forked can be called an original. A fork becomes one with `repo promote`.
 */
export async function addLineage(
  target: PolicyTarget,
  lineage: 'fork' | 'original' | undefined
): Promise<void> {
  const repo = target.repo;
  if (repo?.madeByFork) {
    if (lineage === 'original') {
      throw new ValidationError(
        t('commands.repo.policy.lineageIsFork', {
          name: repo.name,
          command: promoteCommand(await exactRef(repo.name)),
        })
      );
    }
    target.params.grand = repo.grandGuid;
    target.params.lineage_by = 'proven';
    return;
  }
  if (lineage === undefined) return;
  if (!repo) throw new ValidationError(t('commands.repo.policy.lineageNeedsRef'));
  target.params = { ...target.params, ...statementOf(repo, lineage) };
}

/** The statement of a lineage that no fork proves: a person's, or what the record of an original says already. */
function statementOf(repo: PolicyRepo, lineage: 'fork' | 'original'): Record<string, unknown> {
  if (lineage === 'fork' && !repo.grandGuid) {
    throw new ValidationError(t('commands.repo.policy.lineageNoParent', { name: repo.name }));
  }
  const grand = lineage === 'fork' ? repo.grandGuid : repo.guid;
  if (isPersonAtTerminal()) return { grand, lineage_by: 'person' };
  // Without lineage_by it is a bare statement, which undoes nothing the machine knows better.
  if (lineage === 'original' && repo.grand) return { grand };
  throw personOnlyValue(t('errors.agent.lineageByPerson', { name: repo.name, lineage }));
}

/** Somebody who can be asked, and whose yes is not one given in advance: no agent, served request, script or `--yes`. */
export function isPersonAtTerminal(): boolean {
  if (yesGiven() || currentRequestContext() || isAgentEnvironment()) return false;
  return process.stdin.isTTY === true;
}

/** Who orders a setting of a fork, as renet notes it beside the setting: the client, and `person` for one at a terminal. */
export function whoSays(): { by?: 'person'; through: string } {
  const through = `rdc ${VERSION}`;
  return isPersonAtTerminal() ? { by: 'person', through } : { through };
}

/** Who orders the limits of an app. renet takes the word in every order, and lets a program set less for a copy than a person. */
export const whoOrders = (): 'person' | 'program' => (isPersonAtTerminal() ? 'person' : 'program');

/**
 * Before a person's `fork` reaches the machine or the config: ask, because it stops part of the app and lets AI agents
 * change it. A no ends the command. What is known to be a fork already is not asked about again.
 */
export async function confirmFork(
  repo: PolicyRepo | undefined,
  lineage: 'fork' | 'original' | undefined
): Promise<void> {
  if (lineage !== 'fork' || !repo || repo.knownFork) return;
  if (await askConfirm(t('commands.repo.policy.confirmFork', { name: repo.name }))) return;
  throw new ValidationError(t('commands.repo.policy.forkDeclined', { name: repo.name }));
}

/** Keep what a person said in the config, where every rule that protects real apps reads it. What the record says already needs none. */
export async function recordLineage(repoKey: string, lineage: 'fork' | 'original'): Promise<void> {
  const repo = await configService.getRepository(repoKey);
  if (!repo || repoLineageOf(repo) === lineage || isMadeByFork(repo)) return;
  await configService.addRepository(repoKey, { ...repo, lineage });
}

/** A renet from before `--lineage-by` answers success and leaves the record as it was, so the answer has to say it. */
export function assertLineageTaken(
  answer: Record<string, unknown>,
  lineage: string,
  name: string
): void {
  if (answer.lineage !== lineage) {
    throw new Error(t('commands.repo.policy.lineageNotTaken', { name, lineage }));
  }
}

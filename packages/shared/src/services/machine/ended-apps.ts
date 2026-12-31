/**
 * What `machine health` says of an app that did not start and of a container that ended with an error. Neither has a fix: a
 * person looks at the reason first. A container that is listed as ended is easy to miss otherwise, because the app beside it
 * can go on without it.
 */

import type {
  ContainerInfo,
  ListResult,
  RepositoryInfo,
} from '../../renet-contract/data/list-types.generated.js';
import { type HealthCheckContext, issue } from './health-context.js';

export interface EndedAppsOptions {
  /** The listing before anything was taken out of it for a connection with limits, so what may not be named can be counted. */
  wholeListing?: ListResult;
  /** How an app is called, by its id. `null` for one that this connection may not name. */
  appLabel?: (guid: string) => string | null;
}

/** `Exited (137) 3 minutes ago` -> 137. */
export function exitCodeOf(status: string): number | null {
  const m = /exited\s*\((\d+)\)/i.exec(status);
  return m ? Number(m[1]) : null;
}

/**
 * An end that was asked for: a clean one, and the two signals of a stop. 137 is killed from outside, mostly a stop that took too long, and
 * the listing does not say whether the memory ran out.
 */
const ASKED_FOR = new Set([0, 130, 137, 143]);

/** The names that renet gives: the day in UTC, and from the second one of a day on its number. */
const PUT_ASIDE = /.-aside-\d{8}(?:-(?:[2-9]|[1-9]\d+))?$/;

/** A container that was put aside is meant to stay down, so its end is no finding and nothing starts it. */
export const isPutAside = (containerName: string): boolean => PUT_ASIDE.test(containerName);

function endedWithError(container: ContainerInfo): boolean {
  if (container.state !== 'exited' || isPutAside(container.name)) return false;
  const code = exitCodeOf(container.status);
  return code !== null && !ASKED_FOR.has(code);
}

/** Whether the containers of an app run, so that nobody starts a running app again only because its last start did not end well. */
function whatRuns(guid: string, containers: readonly ContainerInfo[]): string {
  const own = containers.filter((c) => c.repository === guid && !isPutAside(c.name));
  if (!own.some((c) => c.state === 'running')) return '';
  // One that has done its work has nothing to run for.
  const down = own.filter((c) => c.state !== 'running' && exitCodeOf(c.status) !== 0);
  return down.length === 0
    ? '. Its containers run'
    : `. Its containers run, but not ${down.map((c) => c.name).join(', ')}`;
}

const NOT_COVERED = 'that this connection does not cover';

/** The apps whose last start failed, each once. renet keeps the reason until a start ends well or a person stops it. */
function checkFailedStarts(
  failed: readonly RepositoryInfo[],
  containers: readonly ContainerInfo[],
  label: (guid: string) => string | null,
  machineName: string,
  ctx: HealthCheckContext
): void {
  let unnamed = 0;
  for (const { name: guid, start_error: reason = '', network_id: networkId } of failed) {
    const app = label(guid);
    if (app === null) {
      unnamed += 1;
      continue;
    }
    const why = reason.trim().replace(/\.$/, '');
    const text = `The last start of ${app} did not end well: ${why}${whatRuns(guid, containers)}`;
    issue(ctx, 1, text, {
      code: 'repo.start-failed',
      subject: app,
      target: { repository: guid, networkId },
    });
  }
  if (unnamed > 0) {
    issue(ctx, 1, `The last start of ${unnamed} app(s) ${NOT_COVERED} did not end well`, {
      code: 'repo.start-failed',
      subject: machineName,
    });
  }
}

function checkEndedContainers(
  ended: readonly ContainerInfo[],
  label: (guid: string) => string | null,
  machineName: string,
  ctx: HealthCheckContext
): void {
  let unnamed = 0;
  for (const container of ended) {
    const { name, repository, status } = container;
    const app = repository ? label(repository) : '';
    if (app === null) {
      unnamed += 1;
      continue;
    }
    const subject = app ? `${app}/${name}` : name;
    issue(ctx, 1, `Container ${subject} has ended with an error: ${status}`, {
      code: 'container.ended',
      subject,
      target: { container: name, repository: repository || undefined },
    });
  }
  if (unnamed > 0) {
    issue(ctx, 1, `${unnamed} container(s) of apps ${NOT_COVERED} ended with an error`, {
      code: 'container.ended',
      subject: machineName,
    });
  }
}

/** The start that failed comes first and stands for its containers. An app that a command works on is left out. */
export function checkEndedApps(
  listing: ListResult,
  { wholeListing = listing, appLabel = (guid) => guid }: EndedAppsOptions,
  machineName: string,
  ctx: HealthCheckContext
): void {
  // An older renet, and one without an app, can leave a list out.
  const { repositories, jobs } = wholeListing as Partial<ListResult>;
  const failed = (repositories ?? []).filter((repo) => repo.start_error);
  const leftOut = new Set(failed.map((repo) => repo.name));
  for (const { state, repo_guid: app } of jobs ?? []) {
    if (state === 'running' && app) leftOut.add(app);
  }
  const containers = wholeListing.containers?.containers ?? [];
  const ended = containers.filter(
    (container) => !leftOut.has(container.repository) && endedWithError(container)
  );
  checkFailedStarts(failed, containers, appLabel, machineName, ctx);
  checkEndedContainers(ended, appLabel, machineName, ctx);
}

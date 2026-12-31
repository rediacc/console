import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { requireStepOutput } from '../services/jobs/step-output.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { namesAtHand } from '../utils/names-at-hand.js';
import { executeRepoFunction } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { assertMachineExists } from './_validate.js';

/** `repository freeze` answers with the freeze record as `repository status` shows it (renet pkg/proxy FreezeStatus). */
export interface FreezeStatus {
  frozen?: boolean;
  frozenAt?: string;
  expiresAt?: string;
  expired?: boolean;
  maintenancePage?: boolean;
  hosts?: string[];
  pausedCount?: number;
}

/** The hold of a repository: while it stands, the repository has no address and no certificate is requested for it (renet HoldAnswer). */
export interface RouteHoldStatus {
  held?: boolean;
  state?: string;
  reason?: string;
}

/** `repository thaw` answers with what it resumed (renet pkg/repository ThawResult). */
interface ThawResult {
  wasFrozen?: boolean;
  skipped?: boolean;
  resumed?: string[] | null;
  missing?: string[] | null;
}

/** One side of a route switch (renet pkg/proxy/routeswitch Switch); `role` is set when `repository status` reports it. */
export interface RouteSwitchStatus {
  switched_at?: string;
  parent_guid?: string;
  parent_name?: string;
  fork_guid?: string;
  fork_name?: string;
  role?: 'parent' | 'fork';
}

/** `repository route switch|reset` answers with the action and the router's view of it. */
interface RouteSwitchResult {
  switch?: RouteSwitchStatus;
  action?: 'switched' | 'reset' | 'none';
  router_error?: string;
  rewritten?: string[] | null;
  unmatched?: string[] | null;
  pending?: string[] | null;
  router_applied?: boolean;
}

interface FreezeOptions {
  maintenancePage?: boolean;
  max?: string;
  debug?: boolean;
}

/** Print a captured JSON answer as is outside the table format; true when it was printed so. */
function printedAsData(record: unknown): boolean {
  const format = getOutputFormat();
  if (format === 'table') return false;
  outputService.print(record, format);
  return true;
}

/** The text line of a freeze record, as `repo freeze` and `repo status` print it. */
export function freezeLine(status: FreezeStatus): string {
  const vars = {
    since: status.frozenAt ?? '-',
    until: status.expiresAt ?? '-',
    paused: String(status.pausedCount ?? 0),
  };
  if (status.expired) return t('commands.repo.freeze.statusExpired', vars);
  return status.maintenancePage
    ? t('commands.repo.freeze.statusPage', vars)
    : t('commands.repo.freeze.status', vars);
}

/** The text line of a hold, as `repo status` prints it. An AI reads this line too, so it states the fact and names no command that opens the app. */
export function routeHoldLine(hold: RouteHoldStatus): string {
  return t('commands.repo.route.statusHeld', { reason: hold.reason ?? hold.state ?? '-' });
}

/** A repository's label in a route line: its name when renet or the config knows one, else its GUID. */
function routeLabel(name: string | undefined, guid: string | undefined): string {
  // An empty name is renet's "none known" (omitempty), so it falls through like an absent one.
  if (name) return name;
  if (guid) return namesAtHand(guid);
  return '-';
}

/** The text line of a route switch, as `repo status` prints it for either side. */
export function routeSwitchLine(s: RouteSwitchStatus): string {
  const vars = {
    parent: routeLabel(s.parent_name, s.parent_guid),
    fork: routeLabel(s.fork_name, s.fork_guid),
    since: s.switched_at ?? '-',
  };
  return s.role === 'fork'
    ? t('commands.repo.route.statusFork', vars)
    : t('commands.repo.route.statusParent', vars);
}

bindStepHandler('renderFreezeResult', ({ output }) => {
  const text = requireStepOutput(output, 'repo freeze');
  if (text === undefined) return Promise.resolve();
  const status = parseCapturedJson<FreezeStatus>(text);
  if (!printedAsData(status)) {
    outputService.info(freezeLine(status));
    if (status.hosts?.length) {
      outputService.info(t('commands.repo.freeze.hosts', { hosts: status.hosts.join(', ') }));
    }
  }
  return Promise.resolve();
});

bindStepHandler('renderThawResult', ({ output }) => {
  const text = requireStepOutput(output, 'repo thaw');
  if (text === undefined) return Promise.resolve();
  const result = parseCapturedJson<ThawResult>(text);
  if (printedAsData(result)) return Promise.resolve();
  if (!result.wasFrozen) {
    outputService.info(t('commands.repo.thaw.notFrozen'));
    return Promise.resolve();
  }
  outputService.info(
    t('commands.repo.thaw.resumed', { count: String(result.resumed?.length ?? 0) })
  );
  if (result.missing?.length) {
    outputService.warn(t('commands.repo.thaw.missing', { containers: result.missing.join(', ') }));
  }
  return Promise.resolve();
});

bindStepHandler('renderRouteResult', ({ output }) => {
  const text = requireStepOutput(output, 'repo route');
  if (text === undefined) return Promise.resolve();
  const res = parseCapturedJson<RouteSwitchResult>(text);
  if (printedAsData(res)) return Promise.resolve();
  const s = res.switch ?? {};
  const parent = routeLabel(s.parent_name, s.parent_guid);
  if (res.action === 'none') {
    outputService.info(t('commands.repo.route.reset.none'));
    return Promise.resolve();
  }
  if (res.action === 'switched') {
    outputService.info(
      t('commands.repo.route.switch.switched', {
        parent,
        fork: routeLabel(s.fork_name, s.fork_guid),
        count: String(res.rewritten?.length ?? 0),
      })
    );
  } else if (res.action === 'reset') {
    outputService.info(t('commands.repo.route.reset.reset', { parent }));
  }
  // An action renet did not name is never reported as a reset; the gaps below still print.
  warnRouteGaps(res);
  return Promise.resolve();
});

/** The route report's warnings: parent services the fork does not run, and a router that has not applied the change. */
function warnRouteGaps(res: RouteSwitchResult): void {
  if (res.unmatched?.length) {
    outputService.warn(t('commands.repo.route.unmatched', { services: res.unmatched.join(', ') }));
  }
  if (res.router_error) {
    outputService.warn(t('commands.repo.route.routerUnreachable', { error: res.router_error }));
  } else if (res.router_applied === false) {
    outputService.warn(
      t('commands.repo.route.routerPending', { services: (res.pending ?? []).join(', ') })
    );
  }
}

/** Resolve a docker repository ref for a freeze or route verb; a kube repository has no router hosts to freeze or switch. */
async function resolveDockerRepo(ref: string, verb: string) {
  const resolved = await resolveRepoRef(ref);
  if (resolved.kubeCluster) {
    throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb }));
  }
  await assertMachineExists(resolved.machineName);
  return resolved;
}

async function handleFreeze(ref: string, options: FreezeOptions): Promise<void> {
  const { name, repoKey, machineName } = await resolveDockerRepo(ref, 'freeze');
  const params: Record<string, unknown> = {};
  if (options.maintenancePage) params.maintenance_page = true;
  if (options.max !== undefined) params.max = options.max;
  await executeRepoFunction(
    'repository_freeze',
    repoKey,
    machineName,
    params,
    {
      debug: options.debug,
      captureOutput: true,
      job: { verb: 'repo freeze', steps: [planStep('renderFreezeResult')] },
    },
    {
      starting: t('commands.repo.freeze.starting', { repository: name, machine: machineName }),
      completed: t('commands.repo.freeze.completed', { repository: name }),
      failed: t('commands.repo.freeze.failed'),
    }
  );
}

async function handleThaw(ref: string, options: { debug?: boolean }): Promise<void> {
  const { name, repoKey, machineName } = await resolveDockerRepo(ref, 'thaw');
  await executeRepoFunction(
    'repository_thaw',
    repoKey,
    machineName,
    {},
    {
      debug: options.debug,
      captureOutput: true,
      job: { verb: 'repo thaw', steps: [planStep('renderThawResult')] },
    },
    {
      starting: t('commands.repo.thaw.starting', { repository: name, machine: machineName }),
      completed: t('commands.repo.thaw.completed', { repository: name }),
      failed: t('commands.repo.thaw.failed'),
    }
  );
}

/**
 * The route switch params: the fork's GUID and network ID. The fork must be a fork of the parent on the
 * parent's machine, since one router serves both; renet checks the same and that both dockerds answer.
 */
export async function routeSwitchParams(
  parent: { name: string; repoKey: string; machineName: string },
  forkRef: string
): Promise<Record<string, unknown>> {
  const fork = await resolveRepoRef(forkRef, { readOnly: true });
  const parentCfg = await configService.getRepository(parent.repoKey);
  const forkCfg = await configService.getRepository(fork.repoKey);
  if (!parentCfg || !forkCfg) {
    throw new ValidationError(
      t('commands.repo.route.switch.notFound', { name: parentCfg ? fork.name : parent.name })
    );
  }
  if (parentCfg.grandGuid && parentCfg.grandGuid !== parentCfg.repositoryGuid) {
    throw new ValidationError(t('commands.repo.route.switch.parentIsFork', { name: parent.name }));
  }
  if (forkCfg.grandGuid !== parentCfg.repositoryGuid || fork.repoKey === parent.repoKey) {
    throw new ValidationError(
      t('commands.repo.route.switch.notAFork', { fork: fork.name, parent: parent.name })
    );
  }
  if (fork.machineName !== parent.machineName) {
    throw new ValidationError(
      t('commands.repo.route.switch.otherMachine', {
        fork: fork.name,
        forkMachine: fork.machineName,
        machine: parent.machineName,
      })
    );
  }
  return {
    to: forkCfg.repositoryGuid,
    ...(forkCfg.networkId ? { fork_network_id: forkCfg.networkId } : {}),
  };
}

async function handleRouteSwitch(
  ref: string,
  options: { to: string; debug?: boolean }
): Promise<void> {
  const parent = await resolveDockerRepo(ref, 'route switch');
  const params = await routeSwitchParams(parent, options.to);
  await executeRepoFunction(
    'repository_route_switch',
    parent.repoKey,
    parent.machineName,
    params,
    {
      debug: options.debug,
      captureOutput: true,
      job: { verb: 'repo route switch', steps: [planStep('renderRouteResult')] },
    },
    {
      starting: t('commands.repo.route.switch.starting', {
        repository: parent.name,
        fork: options.to,
        machine: parent.machineName,
      }),
      completed: t('commands.repo.route.switch.completed', { repository: parent.name }),
      failed: t('commands.repo.route.switch.failed'),
    }
  );
}

async function handleRouteReset(ref: string, options: { debug?: boolean }): Promise<void> {
  const parent = await resolveDockerRepo(ref, 'route reset');
  await executeRepoFunction(
    'repository_route_reset',
    parent.repoKey,
    parent.machineName,
    {},
    {
      debug: options.debug,
      captureOutput: true,
      job: { verb: 'repo route reset', steps: [planStep('renderRouteResult')] },
    },
    {
      starting: t('commands.repo.route.reset.starting', {
        repository: parent.name,
        machine: parent.machineName,
      }),
      completed: t('commands.repo.route.reset.completed', { repository: parent.name }),
      failed: t('commands.repo.route.reset.failed'),
    }
  );
}

/**
 * Register `repo freeze|thaw` (PLAN-ai-security-fixes-mobile RV3) and `repo route switch|reset` (RV4): a write
 * freeze behind a 503 maintenance answer, and a blue-green switch of a grand repository's routes to one of its forks.
 */
export function registerRepoFreezeCommands(repo: Command): void {
  repo
    .command('freeze')
    .summary(t('commands.repo.freeze.descriptionShort'))
    .description(t('commands.repo.freeze.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--maintenance-page', t('commands.repo.freeze.maintenancePageOption'))
    .option('--max <duration>', t('commands.repo.freeze.maxOption'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: FreezeOptions) => {
      try {
        await handleFreeze(ref, options);
      } catch (error) {
        handleError(error);
      }
    });

  repo
    .command('thaw')
    .summary(t('commands.repo.thaw.descriptionShort'))
    .description(t('commands.repo.thaw.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: { debug?: boolean }) => {
      try {
        await handleThaw(ref, options);
      } catch (error) {
        handleError(error);
      }
    });

  const route = repo
    .command('route')
    .summary(t('commands.repo.route.descriptionShort'))
    .description(t('commands.repo.route.description'));

  route
    .command('switch')
    .summary(t('commands.repo.route.switch.descriptionShort'))
    .description(t('commands.repo.route.switch.description'))
    .argument('<parent>', t('commands.repo.route.parentArgument'))
    .requiredOption('--to <fork>', t('commands.repo.route.switch.toOption'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: { to: string; debug?: boolean }) => {
      try {
        await handleRouteSwitch(ref, options);
      } catch (error) {
        handleError(error);
      }
    });

  route
    .command('reset')
    .summary(t('commands.repo.route.reset.descriptionShort'))
    .description(t('commands.repo.route.reset.description'))
    .argument('<parent>', t('commands.repo.route.parentArgument'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: { debug?: boolean }) => {
      try {
        await handleRouteReset(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
}

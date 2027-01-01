/**
 * Whether a machine's router and hub run the installed engine. An upload that was told to leave them alone, or a restart that
 * failed, leaves them on an older one, and a later command uploads nothing. So the look is part of a call that every provision
 * makes anyway, and an older engine makes a restart due like an upload does.
 */

import type { SFTPClient } from '../../remote/sftp/index.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { warnOnce } from '../core/notices.js';
import { reportDaemonUpgrade, upgradeDaemons, withRepoNamesOf } from './renet-daemons.js';
import type { RenetSlotPaths } from './renet-inspect.js';
import type { InstallResult, NamedMachine, ProvisionOptions } from './renet-provisioner-types.js';

/** Systemd service name for the route server */
const ROUTER_SERVICE = 'rediacc-router';

const HUB_SERVICE = 'rediacc-hub';

/**
 * What {@link olderEngineCheck} says about each of them, in the output of the call it is part of. `STAYS`: it was restarted for
 * this very engine and runs an older one all the same, as with a unit that names another program. It is not restarted again.
 */
const ROUTER_OLD = 'ROUTER_OLD';
const ROUTER_STAYS = 'ROUTER_STAYS';
const HUB_OLD = 'HUB_OLD';
const HUB_STAYS = 'HUB_STAYS';

/** The router is on the installed engine, and its unit could not be written anew for it ({@link renewUnit}). */
const UNIT_STAYS = 'UNIT_STAYS';

/** Before what a failed `proxy install` wrote to stderr, in base64 on one line, so that no word of it is taken for one of these. */
const INSTALL_SAID = 'INSTALL_SAID';

/** Another call is replacing the router, and `proxy install` ended with renet's exit code for that, having changed nothing. */
const INSTALL_BUSY = 'INSTALL_BUSY';
const BUSY_EXIT = 75;

/** Shell that runs `proxy install`, true when it has worked. What it says of a failure is kept for {@link sayInstall}. */
const tryInstall = (remoteRenetPath: string): string =>
  `engine_said=$(sudo ${shellQuote(remoteRenetPath)} proxy install 2>&1 >/dev/null)`;
const sayInstall = `echo "${INSTALL_SAID} $(printf %s "$engine_said" | tail -c 16000 | base64 | tr -d '\\n')"`;

/** What the engine said of a failed install: the message of its last fatal line, or all of it when there is no such line. */
export function engineSaid(output: string): string | undefined {
  const sent = new RegExp(`^${INSTALL_SAID} (\\S+)$`, 'm').exec(output)?.[1];
  if (!sent) return undefined;
  const text = Buffer.from(sent, 'base64').toString('utf-8').trim();
  const quoted = [...text.matchAll(/level=(?:fatal|error) msg=("(?:[^"\\]|\\.)*")/g)].at(-1)?.[1];
  if (!quoted) return text;
  try {
    return String(JSON.parse(quoted));
  } catch {
    return quoted; // an escape of Go that JSON does not have
  }
}

/** Which engine a service was last restarted for. It goes with the next boot, when the service starts anew anyway. */
const markOf = (service: string): string => `/run/${service}.restarted-for`;

/** The installed engine as shell reads it: its file and its inode, since a development build keeps its path. */
const engineId = (currentPath: string): string => {
  const current = shellQuote(currentPath);
  return `"$(readlink -f ${current}):$(stat -Lc %i ${current})"`;
};

/** Shell that notes for which engine a service was restarted. */
function markRestarted(service: string, currentPath: string): string {
  return `{ echo ${engineId(currentPath)} | sudo tee ${markOf(service)} >/dev/null || true; }`;
}

/** Shell that sets `engine_exe` to the program of the running service: empty without one, and when nobody may look. */
function readEngine(service: string): string {
  const pid = `engine_pid=$(systemctl show -p MainPID --value ${service} 2>/dev/null || true)`;
  const exe = 'engine_exe=$(sudo readlink "/proc/$engine_pid/exe" 2>/dev/null || true)';
  return `engine_exe=; ${pid}; case "$engine_pid" in ''|0) ;; *) ${exe} ;; esac`;
}

const isCurrent = (currentPath: string): string =>
  `[ "$engine_exe" = "$(readlink -f ${shellQuote(currentPath)})" ]`;

// With sudo: under a umask of 077 for root nobody else can read the note.
const wasTried = (service: string, currentPath: string): string =>
  `[ "$(sudo cat ${markOf(service)} 2>/dev/null || true)" = ${engineId(currentPath)} ]`;

function checkOne(service: string, currentPath: string, old: string, stays: string): string {
  const say = `if ${wasTried(service, currentPath)}; then ${stays}; else ${old}; fi`;
  return `${readEngine(service)}; if [ -n "$engine_exe" ] && ! ${isCurrent(currentPath)}; then ${say}; fi`;
}

/**
 * Shell that runs `then` unless the service is proven to run the installed engine, which gets `onCurrent`, or was restarted for
 * it in vain.
 */
export function unlessCurrent(
  service: string,
  currentPath: string,
  then: string,
  onCurrent: string
): string {
  const known = `if ${isCurrent(currentPath)}; then ${onCurrent}; elif ${wasTried(service, currentPath)}; then echo ${ROUTER_STAYS}; else ${then}; fi`;
  return `${readEngine(service)}; if [ -n "$engine_exe" ]; then ${known}; else ${then}; fi`;
}

/**
 * Shell that runs `say(word)` for the router and for the hub when the program of the running service is not the one
 * `currentPath` leads to. No service, no systemd or no right to look: nothing. For POSIX sh under `set -eu`; it changes nothing.
 */
export function olderEngineCheck(currentPath: string, say: (word: string) => string): string {
  const router = checkOne(ROUTER_SERVICE, currentPath, say(ROUTER_OLD), say(ROUTER_STAYS));
  return `${router}; ${olderHubCheck(currentPath, say)}`;
}

function olderHubCheck(currentPath: string, say: (word: string) => string): string {
  return checkOne(HUB_SERVICE, currentPath, say(HUB_OLD), say(HUB_STAYS));
}

/** Say that a service stays on an older engine, and what restarts it. */
function warnOlderEngine(service: string, { name, host }: NamedMachine): void {
  warnOnce(
    `${service} on ${name} still runs an older engine. Restart it with: rdc machine restart-services ${name}`,
    `${service}@${host}`
  );
}

/** `proxy install` of the engine at `renetPath` failed. Only the engine knows what that means for the proxy, so its words are passed on. */
function warnInstallFailed(
  { name, host }: NamedMachine,
  renetPath: string,
  isBusy: boolean,
  said = 'it gave no reason.'
): void {
  if (isBusy) {
    warnOnce(
      `The proxy on ${name} was not installed anew yet: ${said}\nA later command tries it again.`,
      `install@${host}`
    );
    return;
  }
  warnOnce(
    `The proxy on ${name} was not installed anew by the updated engine: ${said}\nTo repeat the install: rdc term connect ${name} -c "sudo ${renetPath} proxy install && sudo systemctl restart ${ROUTER_SERVICE}"`,
    `install@${host}`
  );
}

/**
 * The remote command that refreshes an active router after a binary update. A router that is not active is left
 * alone (`is-active` short-circuits the chain, and `|| true` keeps the command from failing the provision). An
 * active one is re-installed with `renet proxy install` before the restart: the updated binary re-renders the
 * rediacc-router unit, whose text carries the Docker socket glob, so a restart alone would leave an upgraded router
 * scanning the old socket layout (agent/plans/PLAN-renet-cross-repo-isolation.md, D5).
 *
 * It is noted before the install begins, which can take minutes and goes on when this connection is lost: each install can replace
 * the proxy, so another command names the older engine and starts none beside it, nor after one that failed. Only when the
 * restart alone has failed, or another call was replacing the router, is the note taken back, and the next command tries again.
 */
export function buildRouterRefreshCommand(remoteRenetPath: string, currentPath: string): string {
  const mark = markRestarted(ROUTER_SERVICE, currentPath);
  return (
    `sudo systemctl is-active --quiet ${ROUTER_SERVICE}` +
    ` && { ${mark}; if ${tryInstall(remoteRenetPath)}; then sudo systemctl restart ${ROUTER_SERVICE} && echo RESTARTED` +
    ` || { sudo rm -f ${markOf(ROUTER_SERVICE)}; echo RESTART_FAILED; }; else if [ $? = ${BUSY_EXIT} ]; then sudo rm -f ${markOf(ROUTER_SERVICE)}; echo ${INSTALL_BUSY}; else ${mark}; fi; ${sayInstall}; echo RESTART_FAILED; fi; } || true`
  );
}

/**
 * Shell for a router that runs the installed engine already. The machine can have restarted it by itself, which leaves the unit
 * as it is, so the unit is written anew, and the router is restarted only when that has changed it.
 */
export function renewUnit(
  remoteRenetPath: string,
  unit = `/etc/systemd/system/${ROUTER_SERVICE}.service`
): string {
  const sum = `sudo cksum ${unit} 2>/dev/null || true`;
  const restart = `sudo systemctl restart ${ROUTER_SERVICE} && echo RESTARTED || echo RESTART_FAILED`;
  const whenChanged = `if [ "$unit_was" != "$(${sum})" ]; then ${restart}; fi`;
  return `unit_was=$(${sum}); if ${tryInstall(remoteRenetPath)}; then ${whenChanged}; else [ $? != ${BUSY_EXIT} ] || echo ${INSTALL_BUSY}; ${sayInstall}; echo ${UNIT_STAYS}; fi`;
}

/** What became of the router in a provision; nothing when it needed nothing. */
export interface RouterOutcome {
  servicesRestarted?: boolean;
  routerRefreshDue?: boolean;
}

const isUnitOf =
  (service: string) =>
  ({ unit }: { unit: string }): boolean =>
    unit === `${service}.service`;

/** Move the hub, and what else `renet daemons upgrade` may restart, onto the installed engine. */
async function refreshHub(
  sftp: Pick<SFTPClient, 'exec'>,
  paths: RenetSlotPaths,
  machine: NamedMachine
): Promise<{ hubStaysOlder: boolean; hasHelpedRouter: boolean }> {
  const report = await upgradeDaemons(sftp, paths.slot, paths.current);
  reportDaemonUpgrade(await withRepoNamesOf(report, machine.name));
  const isHub = isUnitOf(HUB_SERVICE);
  if (report.failed.some(isHub)) {
    await sftp.exec(markRestarted(HUB_SERVICE, paths.current)).catch(() => undefined);
  }
  const hubStaysOlder = [...report.failed, ...report.stale].some(isHub);
  if (hubStaysOlder) warnOlderEngine(HUB_SERVICE, machine);
  return { hubStaysOlder, hasHelpedRouter: report.restarted.some(isUnitOf(ROUTER_SERVICE)) };
}

/** The hub was restarted for this engine already. Each restart signs everybody out, so it is only named. */
function leaveHub(machine: NamedMachine): { hubStaysOlder: boolean; hasHelpedRouter: boolean } {
  warnOlderEngine(HUB_SERVICE, machine);
  return { hubStaysOlder: true, hasHelpedRouter: false };
}

/**
 * Re-install and restart an active router ({@link buildRouterRefreshCommand}), then the hub, unless it was restarted for this
 * engine already: that is asked in the same call. `onlyIfOlder` asks about the router first too: a restart that was put off can
 * have been done in between, by whatever process. A router that could not be renewed is named only after the other daemons had
 * their turn, since that can still restart it. Never throws.
 */
export async function refreshServices(
  sftp: Pick<SFTPClient, 'exec'>,
  paths: RenetSlotPaths,
  machine: NamedMachine,
  onlyIfOlder = false
): Promise<{ restarted: boolean; staysOlder: boolean }> {
  const always = buildRouterRefreshCommand(paths.slot, paths.current);
  const refresh = onlyIfOlder
    ? unlessCurrent(ROUTER_SERVICE, paths.current, always, renewUnit(paths.slot))
    : always;
  const answer = await sftp
    .exec(`${refresh}; ${olderHubCheck(paths.current, (word) => `echo ${word}`)}`)
    .catch(() => 'RESTART_FAILED');
  const said = engineSaid(answer);
  const isBusy = answer.includes(INSTALL_BUSY);
  const output = answer.replaceAll(new RegExp(`^${INSTALL_SAID} .*$`, 'gm'), '');
  const { hubStaysOlder, hasHelpedRouter } = output.includes(HUB_STAYS)
    ? leaveHub(machine)
    : await refreshHub(sftp, paths, machine);
  if (said !== undefined || output.includes(UNIT_STAYS)) {
    warnInstallFailed(machine, paths.slot, isBusy, said);
  }
  const hasFailed = output.includes('RESTART_FAILED') || output.includes(ROUTER_STAYS);
  const routerStaysOlder = hasFailed && !hasHelpedRouter;
  if (routerStaysOlder && !isBusy) warnOlderEngine(ROUTER_SERVICE, machine);
  return {
    restarted: output.includes('RESTARTED'),
    staysOlder: routerStaysOlder || hubStaysOlder,
  };
}

/** Name the services that this provision leaves on an older engine: all that are, or with a restart allowed those it has not helped. */
function warnLeft(
  engines: ReadonlySet<string>,
  mayRestart: boolean,
  machine: NamedMachine
): boolean {
  const isLeft = (old: string, stays: string) =>
    engines.has(stays) || (!mayRestart && engines.has(old));
  const router = isLeft(ROUTER_OLD, ROUTER_STAYS);
  const hub = isLeft(HUB_OLD, HUB_STAYS);
  if (router) warnOlderEngine(ROUTER_SERVICE, machine);
  if (hub) warnOlderEngine(HUB_SERVICE, machine);
  return router || hub;
}

/**
 * Bring the router and the hub onto the installed engine after an update of `current`, or when they run an older one: the
 * router now, or by the caller when it defers that. `lookAgain`: one of them was left on an older engine, and that was said, or
 * the restart was put off, and nobody knows yet whether it is done.
 */
export async function settleServices(
  sftp: Pick<SFTPClient, 'exec'>,
  paths: RenetSlotPaths,
  { engines, currentUpdated }: Pick<InstallResult, 'engines' | 'currentUpdated'>,
  machine: NamedMachine,
  options: ProvisionOptions = {}
): Promise<RouterOutcome & { lookAgain: boolean }> {
  const { restartServices = false } = options;
  const lookAgain = warnLeft(engines, restartServices, machine);
  if (!restartServices) return { lookAgain };
  if (!engines.has(ROUTER_OLD) && !currentUpdated) {
    if (!engines.has(HUB_OLD)) return { lookAgain };
    const { hubStaysOlder } = await refreshHub(sftp, paths, machine);
    return { lookAgain: lookAgain || hubStaysOlder };
  }
  // The refresh of the router brings the hub along.
  if (options.deferRouterRefresh === true) {
    return { routerRefreshDue: true, lookAgain: true };
  }
  // One that was only found older can have been restarted since, by the machine or by another command.
  const refreshed = await refreshServices(sftp, paths, machine, !currentUpdated);
  return {
    servicesRestarted: refreshed.restarted,
    lookAgain: lookAgain || refreshed.staysOlder,
  };
}

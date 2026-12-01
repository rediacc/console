/**
 * What an unattended run does (PLAN-ai-security-fixes-mobile Design C2, C5): the babysitter's checks and the admitted
 * auto-safe fixes against a window's held session or a machine key's configs, and the executor's hold store.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { type AgenticFinding, collectBabysitFindings } from '@rediacc/shared/findings';
import { commandProducers } from '../babysit/collect.js';
import { dispatchCommand, prepareCommand } from './command-dispatch.js';
import type { ServeDeps } from './deps.js';
import type { SessionPrincipal } from './sessions.js';
import type { HoldStore, UnattendedCall, WindowWork } from './unattended.js';

/** The machine `subject` prefix the babysit collector writes (`<machine>: <subject>`). */
function machineOf(finding: Pick<AgenticFinding, 'subject'>): string | undefined {
  const at = finding.subject.indexOf(': ');
  return at > 0 ? finding.subject.slice(0, at) : undefined;
}

function envelopeData(stdout: string): unknown {
  try {
    const parsed = JSON.parse(stdout.trim()) as { data?: unknown };
    return parsed && typeof parsed === 'object' ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The window's work inside `rdc serve`: the babysitter's reads (`machine health`, `machine status --containers`) of
 * every machine of the opener's config, mapped to findings through the one `FINDING_TABLE`, and an admitted fix as
 * `machine repair <machine> --code <code>` (auto-safe fixes only; never `--with-backup`). Every command is
 * authorized as the opener, against the config the held session opens, exactly as `/v1/command` authorizes it; a
 * fix is audited as started before it runs and refused when that record cannot be delivered.
 */
export function serveWindowWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  sessionId: string
): WindowWork {
  return configWork(deps, principal, () => deps.loadConfig(principal, sessionId), false);
}

/**
 * The checks and fixes against one config. `served` hands the config to every dispatch, so a daemon runs against it
 * rather than its enrolled config file (a machine key's configs); the container tier always hands it.
 */
function configWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  load: () => Promise<RdcConfig>,
  served: boolean
): WindowWork {
  let inFlight = 0;

  const run = async (pathKey: string, machine: string, params: Record<string, unknown>) => {
    const entry = getCommand(pathKey);
    const positional = entry?.positionals[0]?.name;
    if (!entry || !positional) throw new Error(`rdc ${pathKey} takes no machine positional`);
    const config = await load();
    deps.authorize({ principal, commandPath: pathKey, config, machineName: machine });
    const prepared = prepareCommand(pathKey, params, { [positional]: machine });
    return dispatchCommand({
      prepared,
      executor: deps.executor,
      onEvent: () => undefined,
      ...(served || deps.mode === 'container' ? { config } : {}),
      ...(principal.tokenId ? { principalTokenId: principal.tokenId } : {}),
    });
  };

  return {
    runChecks: async () => {
      const config = await load();
      const machines = Object.keys(config.resources?.machines ?? {});
      const collection = await collectBabysitFindings(
        commandProducers({
          machines: () => Promise.resolve(machines),
          read: async (pathKey, machine, params) => {
            const outcome = await run(pathKey, machine, params);
            const data = envelopeData(outcome.stdout);
            if (data === undefined || data === null) {
              throw new Error(outcome.result.error ?? `rdc ${pathKey} ${machine} printed no data`);
            }
            return data;
          },
        })
      );
      return collection.findings.map((finding) => ({
        finding,
        dataLoss: 'none',
        ...(machineOf(finding) ? { machine: machineOf(finding) } : {}),
      }));
    },
    applyFix: async (call) => {
      const machine = call.machine ?? machineOf(call.finding);
      if (!machine) throw new Error(`${call.finding.code} names no machine to fix on`);
      const params = { code: call.finding.code };
      const base = {
        principal,
        commandPath: 'machine repair',
        machineName: machine,
        params,
        destructive: false,
      };
      inFlight += 1;
      try {
        await deps.audit?.({
          ...base,
          success: true,
          exitCode: 0,
          durationMs: 0,
          outcome: 'started',
        });
        const outcome = await run('machine repair', machine, params);
        await deps
          .audit?.({
            ...base,
            success: outcome.result.success,
            exitCode: outcome.result.exitCode,
            durationMs: outcome.result.durationMs,
            outcome: outcome.result.success ? 'succeeded' : 'failed',
            ...(outcome.functionName ? { functionName: outcome.functionName } : {}),
          })
          .catch(() => undefined);
      } finally {
        inFlight -= 1;
      }
    },
    taskRunning: () => inFlight > 0,
  };
}

/** One config a machine key opened (machine-key.ts `openMachineKeyConfigs`). */
export interface OpenedConfig {
  configId: string;
  teamId: string | null;
  config: RdcConfig;
}

/**
 * The work of a permanent machine key: every config the key opens is checked, each call tagged with the config it was
 * read from, and an admitted fix runs against that config. `open` is given the CEK the run holds, so the configs are
 * opened with the key the owner sealed to this machine, never read from the daemon's disk.
 */
export function machineKeyWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  open: (cek: CryptoKey) => Promise<OpenedConfig[]>
): WindowWork {
  const works = new Map<string, WindowWork>();
  const workOf = (opened: OpenedConfig): WindowWork =>
    configWork(deps, principal, () => Promise.resolve(opened.config), true);
  return {
    runChecks: async (cek) => {
      works.clear();
      const calls: UnattendedCall[] = [];
      for (const opened of await open(cek)) {
        const work = workOf(opened);
        works.set(opened.configId, work);
        for (const call of await work.runChecks(cek))
          calls.push({ ...call, configId: opened.configId });
      }
      return calls;
    },
    applyFix: async (call, cek) => {
      const work = call.configId ? works.get(call.configId) : undefined;
      if (!work) throw new Error(`${call.finding.code} names no config this key opened`);
      await work.applyFix(call, cek);
    },
    taskRunning: () => [...works.values()].some((w) => w.taskRunning()),
  };
}

/** One held call, as the executor keeps it. */
export interface HeldCall {
  code: string;
  reason: string;
  finding: string;
  subject: string;
  at: string;
}

/**
 * The executor's hold store: every call an unattended run held, kept for the life of the process (holds outlive the
 * window that raised them), the newest {@link HOLDS_KEPT} of them, each also reported through `report`.
 */
export const HOLDS_KEPT = 500;
export function createExecutorHolds(
  report: (held: HeldCall) => void,
  now: () => number = Date.now
): HoldStore & { list: () => readonly HeldCall[] } {
  const held: HeldCall[] = [];
  return {
    hold: (entry) => {
      const item = { ...entry, at: new Date(now()).toISOString() };
      held.push(item);
      if (held.length > HOLDS_KEPT) held.shift();
      report(item);
      return Promise.resolve();
    },
    list: () => held,
  };
}

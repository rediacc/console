/**
 * What an unattended run does (PLAN-ai-security-fixes-mobile Design C2, C5; PLAN-config-unlock-security E7): the
 * babysitter's checks and the admitted auto-safe fixes against the configs an approved slice opens, on the machines
 * the slice was approved for only, and the executor's hold store.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { UnattendedSlicePayload } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { type AgenticFinding, collectBabysitFindings } from '@rediacc/shared/findings';
import { commandProducers } from '../babysit/collect.js';
import { callerOf, dispatchCommand, prepareCommand } from './command-dispatch.js';
import type { ServeDeps } from './deps.js';
import type { SessionPrincipal } from './sessions.js';
import type { HoldStore, UnattendedCall, WindowWork } from './unattended.js';
import { type OpenedConfig, sliceAdmitsMachine } from './unattended-slice.js';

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
 * The checks and fixes against one opened config, on the slice's approved machines only. The config is handed to
 * every dispatch, so a daemon runs against it rather than its enrolled config file.
 */
function configWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  config: RdcConfig,
  admits: (machine: string) => boolean
): WindowWork {
  let inFlight = 0;

  const run = (pathKey: string, machine: string, params: Record<string, unknown>) => {
    const entry = getCommand(pathKey);
    const positional = entry?.positionals[0]?.name;
    if (!entry || !positional) throw new Error(`rdc ${pathKey} takes no machine positional`);
    if (!admits(machine)) {
      throw new Error(`Machine ${machine} is outside the approved unattended slice.`);
    }
    deps.authorize({ principal, commandPath: pathKey, params, config, machineName: machine });
    const prepared = prepareCommand(pathKey, params, { [positional]: machine });
    return dispatchCommand({
      prepared,
      executor: deps.executor,
      onEvent: () => undefined,
      config,
      // A window outlives the request that opened it, so no yes is carried through it: nothing from the servers, no statistics.
      telemetryOrg: { orgId: principal.orgId },
      ...callerOf(deps.mode, principal),
    });
  };

  return {
    runChecks: async () => {
      const machines = Object.keys(config.resources?.machines ?? {}).filter(admits);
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

/**
 * The work of an unattended run: every config the slice opens is checked on its approved machines, each call tagged
 * with the config it was read from, and an admitted fix runs against that config. `open` is given the payload the run
 * holds, so the configs are opened with the slice's leaf keys, never read from the daemon's disk.
 */
export function sliceWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  open: (payload: UnattendedSlicePayload) => Promise<OpenedConfig[]>
): WindowWork {
  const works = new Map<string, WindowWork>();
  return {
    runChecks: async (payload) => {
      works.clear();
      const admits = (machine: string) => sliceAdmitsMachine(payload, machine);
      const calls: UnattendedCall[] = [];
      for (const opened of await open(payload)) {
        const work = configWork(deps, principal, opened.config, admits);
        works.set(opened.configId, work);
        for (const call of await work.runChecks(payload))
          calls.push({ ...call, configId: opened.configId });
      }
      return calls;
    },
    applyFix: async (call, payload) => {
      const work = call.configId ? works.get(call.configId) : undefined;
      if (!work) throw new Error(`${call.finding.code} names no config this slice opened`);
      await work.applyFix(call, payload);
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

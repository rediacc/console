/**
 * The telemetry identity of one executor request.
 *
 * The telemetry service is a process singleton, which is right for the SDK (one
 * exporter, one resource) and wrong for everything that belongs to a single
 * command: for which organization, and which command span is open. Inside the container
 * executor many callers' commands run at once, so those two live here, in an
 * AsyncLocalStorage bound to the dispatch, and never on the singleton.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/** The organization a request works for, as the account server reported it, never as the client asserted it. */
export interface TelemetryOrg {
  orgId: string;
  /** The owner said yes to usage data from the organization's servers. Without it renet gets the off signal. */
  servers?: boolean;
  /** The owner lets the hosted console count commands. Without it nothing of this request is counted. */
  statistics?: boolean;
}

/** The command span currently open for this request. */
interface OpenCommandSpan {
  commandName: string;
  spanKey: string;
}

export interface RequestTelemetryScope {
  org?: TelemetryOrg;
  /** The executor route serving this request (`command`, `job-poll`, `job-cancel`), written on its span as `rediacc.proxy.route`. */
  route?: string;
  open?: OpenCommandSpan;
}

const storage = new AsyncLocalStorage<RequestTelemetryScope>();

export function currentRequestTelemetry(): RequestTelemetryScope | undefined {
  return storage.getStore();
}

export function runWithRequestTelemetry<T>(
  org: TelemetryOrg | undefined,
  fn: () => T,
  route?: string
): T {
  return storage.run({ ...(org ? { org } : {}), ...(route ? { route } : {}) }, fn);
}

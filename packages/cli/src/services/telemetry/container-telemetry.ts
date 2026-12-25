/**
 * Telemetry identity of `serve --mode container`.
 *
 * The container initialises the SDK once, at process start, under its own service
 * name: every dispatched request after that reuses it and only adds spans.
 */

import type { Command } from 'commander';
import { VERSION } from '../../version.js';
import { getSubscriptionServerUrl } from '../account/subscription-auth.js';
import { EXECUTOR_TARGET_ENV } from '../serve/identity.js';
import { fetchOtlpCredentials, plainTelemetryLogin } from './otlp-credentials.js';
import { type TelemetryInitConfig, telemetryService } from './telemetry.js';
import { isTelemetryDisabled, setOwnContainer } from './telemetry-switch.js';

const CONTAINER_EXECUTOR_SERVICE_NAME = 'rediacc-proxy-executor';

/** True for the one command that runs the container tier: `serve --mode container`. */
export function isContainerServe(command: Command): boolean {
  return command.name() === 'serve' && command.opts<{ mode?: string }>().mode === 'container';
}

/**
 * The SDK configuration of the container executor. `rediacc.region` comes from the
 * Worker's executor env (`REDIACC_REGION`); a container without it reports none
 * rather than a guess.
 */
export function containerTelemetryConfig(): TelemetryInitConfig {
  const region = process.env.REDIACC_REGION;
  return {
    serviceName: CONTAINER_EXECUTOR_SERVICE_NAME,
    serviceVersion: VERSION,
    environment: 'production',
    ...(region ? { region } : {}),
  };
}

/** The target of a company that runs the console on systems of its own (workers/proxy/src/org-executor-support.ts). */
const COMPANY_TARGET = 'company';

/**
 * Whether this container runs on Rediacc's own systems: the proxy Worker names a target, and not a company's. Any other
 * container is equipment of a customer, where nothing is sent without the yes of a person.
 */
function onOwnSystems(env: NodeJS.ProcessEnv = process.env): boolean {
  const target = env[EXECUTOR_TARGET_ENV]?.trim();
  return !!target && target !== COMPANY_TARGET;
}

/**
 * Start the container's telemetry. The credential is fetched from the container's
 * own account server, and only when telemetry is enabled: a switched-off process
 * (telemetry-switch.ts) must not cost a network call or start the SDK.
 */
export async function initContainerTelemetry(): Promise<void> {
  setOwnContainer(onOwnSystems());
  if (isTelemetryDisabled()) return;
  const otlpCreds = await fetchOtlpCredentials(getSubscriptionServerUrl(), plainTelemetryLogin);
  telemetryService.setRuntimeOtlpCredentials(otlpCreds);
  await telemetryService.initialize(containerTelemetryConfig());
}

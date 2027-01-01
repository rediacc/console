// CLI Telemetry Service (OTel → Tempo/Prometheus/Loki via Alloy).
//
// Credentials are fetched at runtime from the account server (otlp-credentials.ts), set via `setRuntimeOtlpCredentials()`, and used when constructing the OTel SDK exporter. No credentials are ever baked into the bundle.
//
// On a customer's device nothing is sent before its user said yes (telemetry-switch.ts). The only ID that leaves is the one of
// the organization, and the statistics (metrics) carry no ID at all.
// Use `isTelemetryDisabled()` (re-exported below) to check the state before doing any telemetry-related work, fetching credentials, spawning renet
// with OTLP env vars, or constructing an exporter. All three should skip
// when this returns true.

import {
  type Logger,
  metrics as metricsApi,
  SeverityNumber,
  type Span,
  SpanStatusCode,
  type Tracer,
} from '@opentelemetry/api';
import { type PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { type NodeSDK } from '@opentelemetry/sdk-node';
import { DEFAULTS, UPDATE_DEFAULTS } from '@rediacc/shared/config';
import type { TelemetryConfig } from '@rediacc/shared/telemetry';
import { anonymizeObject, errorToAttributes } from '@rediacc/shared/telemetry';

import { isDevBuild } from '../../utils/platform.js';
import { VERSION as CLI_VERSION } from '../../version.js';
import { readAccountPointer } from '../account/account-pointer.js';
import {
  type CommandInputs,
  cleanText,
  telemetryArgs,
  telemetryOptions,
} from './command-span-inputs.js';
import {
  startProfiling as startProfilingImpl,
  stopProfiling as stopProfilingImpl,
} from './profiling.js';
import { currentRequestTelemetry } from './request-telemetry.js';
import { flattenAttributes } from './telemetry-attrs.js';
import { deviceSwitchedOff, isTelemetryDisabled } from './telemetry-switch.js';

/** `rediacc.proxy.route` for a span opened inside an executor request (PLAN-detached-jobs Design 13); empty outside one. */
function routeAttribute(): Record<string, string> {
  const route = currentRequestTelemetry()?.route;
  return route ? { 'rediacc.proxy.route': route } : {};
}

export { isTelemetryDisabled } from './telemetry-switch.js';

export interface TelemetryInitConfig extends Partial<TelemetryConfig> {
  /** Reported as `rediacc.region` on the resource. Set by the container executor. */
  region?: string;
}
type CliTelemetryConfig = TelemetryInitConfig;

interface CommandTrackingOptions {
  /**
   * Reads the command's raw inputs. They are masked here before the span sees them, and read again when an
   * error text is cleaned, because a dispatched command gets its secret values only after the span opened.
   */
  inputs?: () => CommandInputs;
  /**
   * Key of the span in the active set. Defaults to the command name, which is only
   * unique in a process that runs one command at a time; the executor passes a
   * per-request key so two concurrent `repo list` spans do not overwrite each other.
   */
  spanKey?: string;
}

interface OpenInputs {
  commandName: string;
  read: () => CommandInputs;
}

class CliTelemetryService {
  private sdk: NodeSDK | null = null;
  private tracer: Tracer | null = null;
  private logger: Logger | null = null;
  private metricReader: PeriodicExportingMetricReader | null = null;
  private isEnabled = true as boolean;
  private isInitialized = false as boolean;
  private profilingStarted = false as boolean;
  /** The organization this device is signed in to; inside an executor request the request names it. */
  private orgId: string | undefined;
  private readonly activeSpans: Map<string, Span> = new Map();
  /** Key of the command span this process opened without a request key (the CLI's one command). */
  private processSpanKey: string | undefined;
  /** The inputs behind each open span, and those of the process's own command after it ended. */
  private readonly spanInputs: Map<string, OpenInputs> = new Map();
  private pendingShutdown: Promise<void> | null = null;
  /**
   * OTLP basic-auth token (base64-encoded `user:pass`), set by
   * `setRuntimeOtlpCredentials()` after the CLI fetches credentials from
   * `/telemetry/config`. Null means "no credentials for this region"
   * (bench, on-premise, or region with telemetry disabled): telemetry
   * stays disabled.
   */
  private authToken: string | null = null;
  /** The same credentials as a pair, for the profiler. */
  private credentials: { user: string; pass: string } | null = null;

  // Metrics instruments
  private commandCounter: ReturnType<
    ReturnType<typeof metricsApi.getMeter>['createCounter']
  > | null = null;
  private commandDuration: ReturnType<
    ReturnType<typeof metricsApi.getMeter>['createHistogram']
  > | null = null;
  private errorCounter: ReturnType<ReturnType<typeof metricsApi.getMeter>['createCounter']> | null =
    null;
  private apiCallDuration: ReturnType<
    ReturnType<typeof metricsApi.getMeter>['createHistogram']
  > | null = null;

  /**
   * Provide OTLP credentials fetched from the account server. Must be
   * called before `initialize()` so the OTel SDK exporter is constructed
   * with the correct auth header. Passing `null` clears any previously
   * set credentials; subsequent `initialize()` calls will produce a
   * no-op collector (default-deny).
   */
  setRuntimeOtlpCredentials(creds: { user: string; pass: string; orgId?: string } | null): void {
    this.orgId = creds?.orgId;
    if (creds?.user && creds.pass) {
      this.authToken = Buffer.from(`${creds.user}:${creds.pass}`).toString('base64');
      this.credentials = { user: creds.user, pass: creds.pass };
    } else {
      this.authToken = null;
      this.credentials = null;
    }
  }

  private detectEnvironment(): string {
    // Running via tsx or ts-node means dev mode (./rdc.sh)
    const execArgs = process.execArgv.join(' ');
    if (
      execArgs.includes('tsx') ||
      execArgs.includes('ts-node') ||
      process.argv[1]?.endsWith('.ts')
    ) {
      return 'development';
    }
    return isDevBuild() ? 'development' : DEFAULTS.TELEMETRY.ENVIRONMENT;
  }

  private getEndpoint(): string {
    // Allow endpoint override only in development
    if (this.detectEnvironment() === 'development' && process.env.REDIACC_TELEMETRY_ENDPOINT) {
      return process.env.REDIACC_TELEMETRY_ENDPOINT;
    }

    return 'https://otlp.rediacc.io';
  }

  private resolveUpdateChannel(): string {
    return (
      process.env.REDIACC_UPDATE_CHANNEL ??
      readAccountPointer().updateChannel ??
      UPDATE_DEFAULTS.CHANNEL
    );
  }

  private getExporterHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.authToken) {
      headers['Authorization'] = `Basic ${this.authToken}`;
    }
    return headers;
  }

  async initialize(config?: CliTelemetryConfig): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    if (isTelemetryDisabled()) {
      this.isEnabled = false;
      this.isInitialized = true;
      return;
    }

    // Default-deny: without credentials we never construct the exporter, so no requests are sent and no metadata leaks. Matches renet's default-deny behavior and fixes the unauthenticated-request path
    // from renet#51.
    if (!this.authToken) {
      this.isEnabled = false;
      this.isInitialized = true;
      return;
    }

    try {
      // Lazy-load the OTel SDK factory graph (~1.8 MB of @opentelemetry modules). Only opted-in runs with credentials reach here, so --version/--help/opted-out invocations never execute it.
      const { setupOtelSdk } = await import('./telemetry-setup.js');
      const result = setupOtelSdk({
        endpoint: config?.endpoint ?? this.getEndpoint(),
        serviceName: config?.serviceName ?? DEFAULTS.TELEMETRY.SERVICE_NAME,
        serviceVersion: config?.serviceVersion ?? CLI_VERSION,
        environment: config?.environment ?? this.detectEnvironment(),
        updateChannel: this.resolveUpdateChannel(),
        headers: this.getExporterHeaders(),
        ...(config?.region ? { region: config.region } : {}),
      });

      this.sdk = result.sdk;
      this.tracer = result.tracer;
      this.logger = result.logger;
      this.metricReader = result.metricReader;
      this.commandCounter = result.commandCounter;
      this.commandDuration = result.commandDuration;
      this.errorCounter = result.errorCounter;
      this.apiCallDuration = result.apiCallDuration;
      this.isInitialized = true;
    } catch {
      this.isEnabled = false;
      this.isInitialized = true;
    }
  }

  /** True while an SDK is constructed and exporting (not disabled, not credential-less). */
  isRunning(): boolean {
    return this.isEnabled && this.sdk !== null;
  }

  /** Whether a new span, event or error may be recorded now: a long-running process sees the switch go off too. */
  private records(): boolean {
    return this.isEnabled && !deviceSwitchedOff();
  }

  startProfiling(commandName: string): void {
    if (!this.isEnabled || this.profilingStarted || !this.credentials) {
      return;
    }
    startProfilingImpl(commandName, this.credentials);
    this.profilingStarted = true;
  }

  async stopProfiling(): Promise<void> {
    if (!this.profilingStarted) {
      return;
    }
    await stopProfilingImpl();
  }

  trackEvent(eventName: string, attributes?: Record<string, unknown>): void {
    if (!this.tracer || !this.records()) {
      return;
    }

    try {
      const span = this.tracer.startSpan(eventName);
      const safeAttributes = attributes ? anonymizeObject(attributes) : {};

      span.setAttributes({
        'event.name': eventName,
        'event.timestamp': Date.now(),
        ...this.organizationAttribute(),
        ...this.cleanAttributes(safeAttributes),
      });

      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
    } catch {
      // Fail silently
    }
  }

  startCommand(commandName: string, options?: CommandTrackingOptions): void {
    if (!this.tracer || !this.records()) {
      return;
    }

    try {
      const span = this.tracer.startSpan(`cli.command.${commandName}`);

      const inputs = options?.inputs?.();
      const safeArgs = telemetryArgs(inputs?.args ?? []);
      const safeOptions = telemetryOptions(commandName, inputs?.options ?? {});

      span.setAttributes({
        'cli.command': commandName,
        'cli.args': JSON.stringify(safeArgs),
        'cli.options': JSON.stringify(safeOptions),
        'cli.version': CLI_VERSION,
        ...this.organizationAttribute(),
        ...routeAttribute(),
      });

      const key = options?.spanKey ?? commandName;
      this.activeSpans.set(key, span);
      if (options?.inputs) this.spanInputs.set(key, { commandName, read: options.inputs });
      if (options?.spanKey === undefined) this.processSpanKey = commandName;

      // Log command start
      this.emitLog(SeverityNumber.INFO, `Command started: ${commandName}`, {
        'cli.command': commandName,
        'cli.version': CLI_VERSION,
      });
    } catch {
      // Fail silently
    }
  }

  /** The key of the command now running: the request's own inside a served dispatch, else the process's one. */
  private currentSpanKey(): string | undefined {
    return currentRequestTelemetry()?.open?.spanKey ?? this.processSpanKey;
  }

  /** The cleaner for a text of the command under `key`: no secret, no address, nothing the user typed. */
  private cleanerFor(key: string | undefined): (text: string) => string {
    const open = key === undefined ? undefined : this.spanInputs.get(key);
    return (text) => cleanText(text, open?.commandName, open?.read());
  }

  private cleanAttributes(obj: Record<string, unknown>): Record<string, string | number | boolean> {
    const clean = this.cleanerFor(this.currentSpanKey());
    return Object.fromEntries(
      Object.entries(flattenAttributes(obj)).map(([key, value]) => [
        key,
        typeof value === 'string' ? clean(value) : value,
      ])
    );
  }

  /**
   * Add attributes to the command span now open: the request's own span inside a
   * served dispatch, else the process's one command span. Nothing happens when no
   * span is open or telemetry is off, so a caller never checks first.
   */
  annotateCommand(attributes: Record<string, string | number | boolean>): void {
    if (!this.isEnabled) {
      return;
    }

    try {
      const key = this.currentSpanKey();
      if (key === undefined) {
        return;
      }
      this.activeSpans.get(key)?.setAttributes(attributes);
    } catch {
      // Fail silently
    }
  }

  private buildCommandLogAttrs(
    commandName: string,
    result: { success: boolean; exitCode?: number; error?: string; duration?: number }
  ): Record<string, unknown> {
    const attrs: Record<string, unknown> = {
      'cli.command': commandName,
      'cli.success': result.success,
      'cli.exit_code': result.exitCode ?? (result.success ? 0 : 1),
    };
    if (result.error) {
      attrs['cli.error'] = result.error;
    }
    if (result.duration !== undefined) {
      attrs['cli.duration_ms'] = result.duration;
    }
    return attrs;
  }

  private setOutcome(span: Span, error: string | undefined): void {
    if (!error) {
      span.setStatus({ code: SpanStatusCode.OK });
      return;
    }
    span.setAttributes({ 'cli.error': error });
    span.setStatus({ code: SpanStatusCode.ERROR, message: error });
  }

  endCommand(
    commandName: string,
    result: { success: boolean; exitCode?: number; error?: string; duration?: number },
    spanKey: string = commandName
  ): void {
    if (!this.isEnabled) {
      return;
    }

    try {
      const span = this.activeSpans.get(spanKey);
      if (!span) {
        return;
      }

      span.setAttributes({
        'cli.success': result.success,
        'cli.exit_code': result.exitCode ?? (result.success ? 0 : 1),
      });

      const error = result.error ? this.cleanerFor(spanKey)(result.error) : undefined;
      this.setOutcome(span, error);

      span.end();
      this.activeSpans.delete(spanKey);
      // An error can still surface after the process's own command ended, so its inputs stay.
      if (spanKey !== this.processSpanKey) this.spanInputs.delete(spanKey);

      this.count(commandName, result);

      // Log command completion
      const severity = result.success ? SeverityNumber.INFO : SeverityNumber.ERROR;
      const label = result.success ? 'completed' : 'failed';
      this.emitLog(
        severity,
        `Command ${label}: ${commandName}`,
        this.buildCommandLogAttrs(commandName, { ...result, error })
      );
    } catch {
      // Fail silently
    }
  }

  trackError(error: unknown, context?: Record<string, unknown>): void {
    if (!this.tracer || !this.records()) {
      return;
    }

    try {
      const span = this.tracer.startSpan('cli.error');
      const errorAttrs = errorToAttributes(error, this.cleanerFor(this.currentSpanKey()));
      const safeContext = this.cleanAttributes(context ? anonymizeObject(context) : {});

      span.setAttributes({
        ...errorAttrs,
        ...this.organizationAttribute(),
        ...safeContext,
      });

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorAttrs['error.message'],
      });

      span.end();

      // Record error metric
      if (this.counts()) this.errorCounter?.add(1, { 'error.type': errorAttrs['error.type'] });

      // Log error to Loki
      this.emitLog(SeverityNumber.ERROR, errorAttrs['error.message'], {
        ...errorAttrs,
        ...safeContext,
      });
    } catch {
      // Fail silently
    }
  }

  private emitLog(
    severity: SeverityNumber,
    message: string,
    attributes?: Record<string, unknown>
  ): void {
    if (!this.logger) {
      return;
    }

    try {
      this.logger.emit({
        severityNumber: severity,
        severityText: this.severityToText(severity),
        body: message,
        attributes: {
          ...this.organizationAttribute(),
          ...attributes,
        },
      });
    } catch {
      // Fail silently
    }
  }

  private severityToText(severity: SeverityNumber): string {
    if (severity <= SeverityNumber.DEBUG4) return 'DEBUG';
    if (severity <= SeverityNumber.INFO4) return 'INFO';
    if (severity <= SeverityNumber.WARN4) return 'WARN';
    return 'ERROR';
  }

  shutdown(): Promise<void> {
    if (!this.isEnabled || !this.sdk) {
      return Promise.resolve();
    }

    // Prevent multiple shutdown calls
    if (this.pendingShutdown !== null) {
      return this.pendingShutdown;
    }

    this.pendingShutdown = (async () => {
      try {
        // End any active spans
        for (const [name, span] of this.activeSpans) {
          span.setStatus({ code: SpanStatusCode.ERROR, message: 'CLI shutdown' });
          span.end();
          this.activeSpans.delete(name);
        }

        // Force-flush metrics before SDK shutdown (CLI is short-lived)
        await Promise.race([
          this.metricReader?.forceFlush(),
          new Promise((resolve) => {
            const t = setTimeout(resolve, 3000);
            if (typeof t === 'object' && 'unref' in t) t.unref();
          }),
        ]);

        // Shutdown SDK with timeout to avoid delaying CLI exit
        await Promise.race([
          this.sdk?.shutdown(),
          new Promise((resolve) => {
            const t = setTimeout(resolve, 3000);
            if (typeof t === 'object' && 'unref' in t) t.unref();
          }),
        ]);
      } catch {
        // Fail silently
      }
    })();

    return this.pendingShutdown;
  }

  /** The one ID that is sent: the organization's, of the request or of this device. No person, team or subscription. */
  private organizationAttribute(): Record<string, string> {
    const scope = currentRequestTelemetry();
    const orgId = scope ? scope.org?.orgId : this.orgId;
    return orgId ? { 'user.organization': orgId } : {};
  }

  /** The statistics of one finished command: no ID of anybody stands on them. */
  private count(commandName: string, result: { success: boolean; duration?: number }): void {
    if (!this.counts()) return;
    const attrs = { 'cli.command': commandName, 'cli.success': result.success };
    this.commandCounter?.add(1, attrs);
    if (result.duration !== undefined) this.commandDuration?.record(result.duration, attrs);
  }

  /** Whether this work counts in the statistics: inside a request only when the owner of the organization allows it. */
  private counts(): boolean {
    const scope = currentRequestTelemetry();
    return !scope || scope.org?.statistics === true;
  }
}

// Export singleton instance
export const telemetryService = new CliTelemetryService();

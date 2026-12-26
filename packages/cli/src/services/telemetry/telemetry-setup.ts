import {
  DiagLogLevel,
  diag,
  type Logger,
  logs,
  metrics as metricsApi,
  trace,
} from '@opentelemetry/api';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { AggregationTemporality, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { UPDATE_DEFAULTS } from '@rediacc/shared/config/defaults';
import { debugEnabled } from '../../utils/debug.js';
import { deviceSwitchedOff } from './telemetry-switch.js';

export interface SdkSetupResult {
  sdk: NodeSDK;
  tracer: ReturnType<typeof trace.getTracer>;
  logger: Logger;
  metricReader: PeriodicExportingMetricReader;
  commandCounter: ReturnType<ReturnType<typeof metricsApi.getMeter>['createCounter']>;
  commandDuration: ReturnType<ReturnType<typeof metricsApi.getMeter>['createHistogram']>;
  errorCounter: ReturnType<ReturnType<typeof metricsApi.getMeter>['createCounter']>;
  apiCallDuration: ReturnType<ReturnType<typeof metricsApi.getMeter>['createHistogram']>;
}

/** The last gate before the network: what is still queued when the device's switch goes off is dropped, not sent. */
function dropWhenSwitchedOff<T, R extends { code: number }>(exporter: {
  export(items: T, done: (result: R) => void): void;
}): void {
  const send = exporter.export.bind(exporter);
  exporter.export = (items, done) => {
    if (deviceSwitchedOff()) done({ code: 0 } as R);
    else send(items, done);
  };
}

export function setupOtelSdk(opts: {
  endpoint: string;
  serviceName: string;
  serviceVersion: string;
  environment: string;
  updateChannel?: string;
  region?: string;
  headers: Record<string, string>;
}): SdkSetupResult {
  // The resource also stands on the metrics, so it holds no ID.
  // Suppress OTel SDK diagnostic output unless debug is requested.
  if (!debugEnabled('otel')) {
    diag.setLogger(
      { error() {}, warn() {}, info() {}, debug() {}, verbose() {} },
      DiagLogLevel.NONE
    );
  }

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: opts.serviceName,
    [ATTR_SERVICE_VERSION]: opts.serviceVersion,
    'deployment.environment': opts.environment,
    ...(opts.region ? { 'rediacc.region': opts.region } : {}),
    'update.channel': opts.updateChannel ?? UPDATE_DEFAULTS.CHANNEL,
    'service.platform': 'cli',
    'os.type': process.platform,
    'runtime.name': 'nodejs',
    'runtime.version': process.version,
  });

  const traceExporter = new OTLPTraceExporter({
    url: `${opts.endpoint}/v1/traces`,
    headers: opts.headers,
    timeoutMillis: 5000,
  });

  const metricExporter = new OTLPMetricExporter({
    url: `${opts.endpoint}/v1/metrics`,
    headers: opts.headers,
    timeoutMillis: 5000,
    temporalityPreference: AggregationTemporality.CUMULATIVE,
  });

  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricExporter,
    exportIntervalMillis: 60000,
  });

  const logExporter = new OTLPLogExporter({
    url: `${opts.endpoint}/v1/logs`,
    headers: opts.headers,
    timeoutMillis: 5000,
  });

  dropWhenSwitchedOff(traceExporter);
  dropWhenSwitchedOff(metricExporter);
  dropWhenSwitchedOff(logExporter);

  const sdk = new NodeSDK({
    resource,
    // The default detectors add the process's full command line, its user and the host name to every signal.
    autoDetectResources: false,
    traceExporter,
    metricReaders: [metricReader],
    logRecordProcessors: [new SimpleLogRecordProcessor({ exporter: logExporter })],
  });

  sdk.start();

  const tracer = trace.getTracer(opts.serviceName, opts.serviceVersion);
  const logger = logs.getLogger(opts.serviceName, opts.serviceVersion);
  const meter = metricsApi.getMeter(opts.serviceName, opts.serviceVersion);

  return {
    sdk,
    tracer,
    logger,
    metricReader,
    commandCounter: meter.createCounter('cli.command.count', {
      description: 'Number of CLI commands executed',
    }),
    commandDuration: meter.createHistogram('cli.command.duration', {
      description: 'CLI command execution duration in ms',
      unit: 'ms',
    }),
    errorCounter: meter.createCounter('cli.error.count', {
      description: 'Number of CLI errors',
    }),
    apiCallDuration: meter.createHistogram('cli.api.duration', {
      description: 'CLI API call duration in ms',
      unit: 'ms',
    }),
  };
}

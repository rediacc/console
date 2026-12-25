/**
 * Profiling Service - Pyroscope continuous profiling for CLI.
 *
 * Lazy-loads @pyroscope/nodejs to avoid loading native modules when not needed.
 * Opt-out: telemetry-switch.ts decides, for the start and while the profiler runs.
 */

import { createRequire } from 'node:module';
import { DEFAULTS } from '@rediacc/shared/config';
import { isDevBuild } from '../../utils/platform.js';
import { deviceSwitchedOff, isTelemetryDisabled } from './telemetry-switch.js';

/** How often a running profiler looks at the device's switch. Profiles are sent every 60 seconds. */
const SWITCH_CHECK_MS = 5000;
let switchCheck: NodeJS.Timeout | undefined;

/** Minimal interface for @pyroscope/nodejs methods we use. */
interface PyroscopeModule {
  init(config: {
    appName: string;
    serverAddress: string;
    basicAuthUser: string;
    basicAuthPassword: string;
    tags: Record<string, string>;
  }): void;
  startCpuProfiling(): void;
  startHeapProfiling(): void;
  stopCpuProfiling(): Promise<void>;
  stopHeapProfiling(): Promise<void>;
}

/** Lazy-load @pyroscope/nodejs to avoid loading native module when not needed. */
let pyroscopeModule: PyroscopeModule | null | undefined;
function loadPyroscope(): PyroscopeModule | null {
  if (pyroscopeModule !== undefined) return pyroscopeModule;
  try {
    // Resolve require base: import.meta.url for ESM, __filename for CJS/bundled
    let requireBase: string | undefined;
    if (typeof import.meta.url === 'string') {
      requireBase = import.meta.url;
    } else if (typeof __filename === 'string') {
      requireBase = __filename;
    }
    if (!requireBase) {
      pyroscopeModule = null;
      return null;
    }
    const cjsRequire = createRequire(requireBase);
    const mod = cjsRequire('@pyroscope/nodejs');
    pyroscopeModule = (mod.default ?? mod) as PyroscopeModule;
    return pyroscopeModule;
  } catch {
    pyroscopeModule = null;
    return null;
  }
}

/**
 * Detect whether CLI is running in development (tsx) or production.
 */
function detectEnvironment(): string {
  const execArgs = process.execArgv.join(' ');
  if (
    execArgs.includes('tsx') ||
    execArgs.includes('ts-node') ||
    process.argv[1]?.endsWith('.ts')
  ) {
    return 'development';
  }
  return DEFAULTS.TELEMETRY.ENVIRONMENT;
}

/**
 * Start CPU and heap profiling via Pyroscope, with the credentials the account server handed out: the
 * profile store sits behind the same login as the OTLP endpoint. No credential stands in this source.
 */
export function startProfiling(
  commandName: string,
  credentials: { user: string; pass: string },
  environment?: string
): void {
  if (isTelemetryDisabled()) return;
  try {
    const pyroscope = loadPyroscope();
    if (!pyroscope) return;

    const env = environment ?? (isDevBuild() ? 'development' : detectEnvironment());

    pyroscope.init({
      appName: DEFAULTS.TELEMETRY.SERVICE_NAME,
      serverAddress: DEFAULTS.TELEMETRY.PROFILING_ENDPOINT,
      basicAuthUser: credentials.user,
      basicAuthPassword: credentials.pass,
      tags: {
        command: commandName,
        environment: env,
      },
    });

    pyroscope.startCpuProfiling();
    pyroscope.startHeapProfiling();
    // A daemon outlives the command that started it, so the switch is read again while it runs. The library sends the profile it holds when it stops; nothing follows after that.
    switchCheck = setInterval(() => {
      if (deviceSwitchedOff()) void stopProfiling();
    }, SWITCH_CHECK_MS);
    switchCheck.unref();
  } catch {
    // Fail silently, native module may not be available
  }
}

/**
 * Stop profiling and flush data.
 */
export async function stopProfiling(): Promise<void> {
  clearInterval(switchCheck);
  try {
    const pyroscope = loadPyroscope();
    if (!pyroscope) return;
    await pyroscope.stopCpuProfiling();
    await pyroscope.stopHeapProfiling();
  } catch {
    // Fail silently
  }
}

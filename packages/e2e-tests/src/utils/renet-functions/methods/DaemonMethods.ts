import type { ExecResult, TestFunctionOptions } from '../types';

/**
 * Daemon management methods for RenetFunctionsTestRunner.
 */
export class DaemonMethods {
  constructor(private readonly testFunction: (opts: TestFunctionOptions) => Promise<ExecResult>) {}

  daemonSetup(networkId?: string): Promise<ExecResult> {
    return this.testFunction({
      function: 'daemon_setup',
      networkId,
    });
  }

  daemonTeardown(networkId?: string): Promise<ExecResult> {
    return this.testFunction({
      function: 'daemon_teardown',
      networkId,
    });
  }

  daemonStart(networkId?: string): Promise<ExecResult> {
    return this.testFunction({ function: 'daemon_start', networkId });
  }

  daemonStop(networkId?: string): Promise<ExecResult> {
    return this.testFunction({ function: 'daemon_stop', networkId });
  }

  daemonStatus(networkId?: string): Promise<ExecResult> {
    return this.testFunction({ function: 'daemon_status', networkId });
  }

  daemonRestart(networkId?: string): Promise<ExecResult> {
    return this.testFunction({ function: 'daemon_restart', networkId });
  }

  daemonLogs(networkId?: string): Promise<ExecResult> {
    return this.testFunction({ function: 'daemon_logs', networkId });
  }
}

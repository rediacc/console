import { expect } from '@playwright/test';
import type { ExecResult } from './renet-functions/types';

type Exec = (command: string, timeout?: number) => Promise<ExecResult>;

const ROUTER_UNIT = 'rediacc-router';
const ROUTER_PORT = 7111;
const ROUTER_DATA_DIR = '/var/lib/rediacc/router';

/**
 * Use the route server of the machine when it runs, else start one as the transient unit `unit`. A fresh worker has none.
 * The answer ends the one that was started here, and nothing else.
 */
export async function ensureRouteServer(exec: Exec, unit: string): Promise<() => Promise<void>> {
  const run = async (what: string, command: string, timeout?: number): Promise<string> => {
    const { code, stdout, stderr } = await exec(command, timeout);
    expect(code, `${what}: ${stderr || stdout}`).toBe(0);
    return stdout.trim();
  };
  const active = await exec(`systemctl is-active ${ROUTER_UNIT}`);
  if (active.stdout.trim() === 'active') return async () => {};
  const renet = await run('looking for renet', 'command -v renet');
  // A unit a crashed earlier run left behind would make systemd-run refuse the name.
  await exec(`sudo systemctl stop ${unit} 2>/dev/null || true`);
  await run(
    'starting the route server',
    `sudo mkdir -p ${ROUTER_DATA_DIR} && sudo systemd-run --unit=${unit} --collect ${renet} router --port=${ROUTER_PORT} --base-domain=renet.local --machine-name=${unit} --data-dir=${ROUTER_DATA_DIR} --refresh-interval=3 --watchdog=false`
  );
  const stop = async () => {
    await exec(`sudo systemctl stop ${unit}`);
  };
  try {
    await run(
      'waiting for the route server /health',
      `for i in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:${ROUTER_PORT}/health && exit 0; sleep 1; done; exit 1`,
      60_000
    );
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}

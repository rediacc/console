/**
 * Ask renet whether a repository would accept a compose file: `renet compose-check`, spawned on
 * this computer, runs the rules `renet compose` and the Docker API gate apply. No rule is copied
 * here. The text goes over stdin, so a secret in it never reaches argv or a log.
 */

import { spawn } from 'node:child_process';
import { opsExecutorService } from '../executor/ops-executor.js';

export interface Denial {
  service: string;
  field: string;
  tier: string;
  message: string;
  kind: string;
}

export interface Acceptance {
  denials: Denial[];
  rediaccfileError?: string;
}

export type AcceptanceCheck = (
  compose: string,
  rediaccfile?: string
) => Promise<Acceptance | undefined>;

/** The placeholder mount renet judges against (convergeguard/source.go); a report says "the repository" instead. */
const PLACEHOLDER_MOUNT = / ?\(?\/mnt\/rediacc\/mounts\/00000000-0000-4000-8000-000000000000\)?/g;

function run(binary: string, stdin: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = spawn(binary, ['compose-check'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stdin.on('error', () => undefined);
    child.on('error', () => resolve(undefined));
    child.on('close', (code) =>
      resolve(code === 0 ? Buffer.concat(chunks).toString('utf8') : undefined)
    );
    child.stdin.end(stdin);
  });
}

/** Undefined when the check could not run (no local renet, or one without the command): never read as accepted. */
export const checkAcceptance: AcceptanceCheck = async (compose, rediaccfile) => {
  try {
    const binary = await opsExecutorService.getRenetPath();
    const output = await run(binary, JSON.stringify({ compose, rediaccfile: rediaccfile ?? '' }));
    if (output === undefined) return undefined;
    const result = JSON.parse(output) as {
      status?: string;
      denials?: Denial[];
      rediaccfileError?: string;
    };
    if (typeof result.status !== 'string') return undefined;
    return {
      denials: (result.denials ?? []).map((d) => ({
        ...d,
        message: d.message.replaceAll(PLACEHOLDER_MOUNT, ''),
      })),
      ...(result.rediaccfileError ? { rediaccfileError: result.rediaccfileError } : {}),
    };
  } catch {
    return undefined;
  }
};

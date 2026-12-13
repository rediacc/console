/**
 * The one password login of `machine enrol`, over ssh2. The host key is verified against the
 * lines the scan just read, so the password goes to the host that scan reached. First contact
 * trusts that scan (trust on first use); a path attacker at that moment is not excluded.
 */

import ssh2 from 'ssh2';
import { parseKnownHosts } from '../../utils/host-keys.js';
import type { EnrolSession } from './enrol.js';

const READY_TIMEOUT_MS = 15_000;

export function connectWithPassword(
  target: { host: string; port: number; user: string },
  password: string,
  scannedKnownHosts: string
): Promise<EnrolSession> {
  const pinned = new Set(parseKnownHosts(scannedKnownHosts).map((entry) => entry.key));
  return new Promise((resolve, reject) => {
    const client = new ssh2.Client();
    client
      .on('ready', () => {
        resolve({
          exec: (command, stdin) =>
            new Promise((done, fail) => {
              client.exec(command, (err, stream) => {
                if (err) return fail(err);
                let stdout = '';
                let stderr = '';
                stream.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
                stream.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
                stream.on('close', (code: number | null) =>
                  done({ code: code ?? 1, stdout, stderr })
                );
                stream.end(stdin);
              });
            }),
          close: () => client.end(),
        });
      })
      .on('error', reject)
      .connect({
        host: target.host,
        port: target.port,
        username: target.user,
        password,
        tryKeyboard: false,
        readyTimeout: READY_TIMEOUT_MS,
        hostVerifier: (key: Buffer) => pinned.has(key.toString('base64')),
      });
  });
}

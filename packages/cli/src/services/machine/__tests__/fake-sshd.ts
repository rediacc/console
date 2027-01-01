/** An ssh server in this process, on 127.0.0.1, that records what a client sends it before a login. */
import type { AddressInfo } from 'node:net';
import ssh2, { type AuthContext, type ParsedKey } from 'ssh2';
import { fingerprint } from '../../../utils/host-keys.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';

export interface FakeSshd {
  port: number;
  /** The methods of the authentication messages, in order, `none` included. */
  attempts: string[];
  /** Every password or answer that arrived. */
  secrets: string[];
  connections: number;
  close(): Promise<void>;
}

export interface HostKey {
  key: ParsedKey;
  fingerprint: string;
}

export function newHostKey(): HostKey {
  const key = ssh2.utils.parseKey(generateSSHKeyPair().privateKey) as ParsedKey;
  return { key, fingerprint: fingerprint(key.getPublicSSH().toString('base64')) };
}

/** A key that shows the public half of `victim` and can only sign with its own private half. */
export function stolenFace(victim: HostKey): ParsedKey {
  const own = newHostKey().key;
  own.getPublicSSH = () => victim.key.getPublicSSH();
  return own;
}

/** `hangUp` ends the connection with a reason, as OpenSSH does after too many failures. */
export type AuthRule = (ctx: AuthContext, seen: FakeSshd, hangUp: (text?: string) => void) => void;

/** Refuse everything but the password, which must be the given one. */
export const passwordRule =
  (password: string): AuthRule =>
  (ctx, seen) => {
    if (ctx.method !== 'password') return ctx.reject(['publickey', 'password']);
    seen.secrets.push(ctx.password);
    if (ctx.password === password) ctx.accept();
    else ctx.reject(['publickey', 'password']);
  };

const TOO_MANY_FAILURES = 14;
const DISCONNECT = 1;

interface DisconnectingProtocol {
  disconnect(reason: number): void;
  _packetRW: {
    write: { allocStart: number; alloc(size: number): Buffer; finalize(packet: Buffer): Buffer };
  };
  _cipher: { encrypt(packet: Buffer): void };
}

/** Hang up with `text` as the reason; ssh2's own disconnect sends none, so that message is built here. */
function disconnect(protocol: DisconnectingProtocol, text?: string): void {
  if (text === undefined) return protocol.disconnect(TOO_MANY_FAILURES);
  const { write } = protocol._packetRW;
  const words = Buffer.from(text);
  const at = write.allocStart;
  const packet = write.alloc(1 + 4 + 4 + words.length + 4);
  packet[at] = DISCONNECT;
  packet.writeUInt32BE(TOO_MANY_FAILURES, at + 1);
  packet.writeUInt32BE(words.length, at + 5);
  packet.set(words, at + 9);
  packet.writeUInt32BE(0, at + 9 + words.length);
  protocol._cipher.encrypt(write.finalize(packet));
}

export function startFakeSshd(hostKey: ParsedKey, rule: AuthRule, port = 0): Promise<FakeSshd> {
  const open = new Set<{ end(): void }>();
  const server = new ssh2.Server({ hostKeys: [{ key: hostKey as never }] }, (client) => {
    const { _protocol: protocol } = client as unknown as { _protocol: DisconnectingProtocol };
    seen.connections += 1;
    open.add(client);
    client.on('authentication', (ctx) => {
      seen.attempts.push(ctx.method);
      rule(ctx, seen, (text) => disconnect(protocol, text));
    });
    client.on('error', () => undefined);
    client.on('close', () => open.delete(client));
    client.on('session', (accept) => {
      accept().on('exec', (acceptExec) => {
        const stream = acceptExec();
        stream.write('ran\n');
        stream.exit(0);
        stream.end();
      });
    });
  });
  const seen: FakeSshd = {
    port: 0,
    attempts: [],
    secrets: [],
    connections: 0,
    close: () =>
      new Promise((resolve) => {
        for (const client of open) client.end();
        server.close(() => resolve());
      }),
  };
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      seen.port = (server.address() as AddressInfo).port;
      resolve(seen);
    });
  });
}

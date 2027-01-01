/** A connect that is given up ends at once, and its socket no longer keeps the process (client.ts). */
import { generateKeyPairSync } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { seamedSftpClient } from '../../__tests__/sftp-client-seam.js';
import { SshConnectError } from '../sftp/connect-error.js';

const privateKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs1', format: 'pem' })
  .toString();

let server: Server | undefined;
const sockets: Socket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.destroy();
  server?.close();
});

/** A server that takes the connection and never says a word. */
async function silentServer(): Promise<{
  port: number;
  taken: Promise<void>;
  left: Promise<void>;
}> {
  let onTaken = () => {};
  let onLeft = () => {};
  const taken = new Promise<void>((resolve) => {
    onTaken = resolve;
  });
  const left = new Promise<void>((resolve) => {
    onLeft = resolve;
  });
  server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => undefined);
    socket.on('close', onLeft);
    socket.resume();
    onTaken();
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as { port: number }).port, taken, left };
}

describe('giveUp', () => {
  it('ends a connect whose machine takes the connection and says nothing', async () => {
    const { port, taken, left } = await silentServer();
    const client = seamedSftpClient({
      ...{ host: '127.0.0.1', port, username: 'u', privateKey, timeout: 60_000 },
      // It would be tried after an address that does not answer.
      ipv6: '::1',
    });
    const connecting = client.connect();
    await taken;
    client.giveUp();
    await expect(connecting).rejects.toBeInstanceOf(SshConnectError);
    await left;
    expect(sockets).toHaveLength(1);
    expect(client.isConnected()).toBe(false);
  });

  it('ends a connect that has not dialed yet', async () => {
    const { port } = await silentServer();
    const client = seamedSftpClient({
      ...{ host: '127.0.0.1', port, username: 'u', privateKey, timeout: 1_000 },
    });
    // The learned address is looked at first, so no socket is open at this point.
    const connecting = client.connect();
    client.giveUp();
    await expect(connecting).rejects.toBeInstanceOf(SshConnectError);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sockets).toHaveLength(0);
  });
});

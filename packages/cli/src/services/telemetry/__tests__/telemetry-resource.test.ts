/**
 * The resource stamped on every span, log record and metric names the program and its platform only. A file of
 * its own: the OpenTelemetry globals bind to the first SDK a process starts.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SeverityNumber } from '@opentelemetry/api';
import { afterEach, describe, expect, it } from 'vitest';
import { setupOtelSdk } from '../telemetry-setup.js';
import { writeTelemetryAnswer } from '../telemetry-switch.js';

let server: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });
  server = undefined;
});

async function collector(): Promise<{
  endpoint: string;
  paths: string[];
  bodies: Map<string, string>;
}> {
  const paths: string[] = [];
  const bodies = new Map<string, string>();
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      paths.push(req.url ?? '');
      bodies.set(req.url ?? '', Buffer.concat(chunks).toString('latin1'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { endpoint: `http://127.0.0.1:${port}`, paths, bodies };
}

describe('the exported resource', () => {
  it('sends no command line, user name, host name or session of the process', async () => {
    const { endpoint, bodies } = await collector();
    const argv = process.argv;
    process.argv = [...argv, 'S3NTINEL-argument'];
    writeTelemetryAnswer('on');
    try {
      const setup = setupOtelSdk({
        endpoint,
        serviceName: 'rdc-test',
        serviceVersion: '0.0.0-dev',
        environment: 'test',
        headers: {},
      });
      setup.tracer.startSpan('smoke').end();
      setup.logger.emit({ severityNumber: SeverityNumber.INFO, body: 'smoke' });
      setup.commandCounter.add(1);
      await setup.metricReader.forceFlush();
      await setup.sdk.shutdown();
    } finally {
      process.argv = argv;
    }
    for (const path of ['/v1/traces', '/v1/logs', '/v1/metrics']) {
      expect(bodies.get(path), path).toContain('rdc-test');
      expect(bodies.get(path), path).not.toMatch(
        /S3NTINEL-argument|process\.command|process\.owner|host\.name|session/
      );
    }
  });
});

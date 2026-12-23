/**
 * The signed licence renet's `license-scan --with-license` reports (`currentLicense`, operator ruling 2026-12-21) is
 * read over the connection the batch holds, outside any job, and goes to the account server's batch request and nowhere
 * else: not through a job (whose output the machine journals and a served command returns), not into the batch's result
 * (which `plan refresh`, the backup schedule and the licence recovery print or log), not onto stdout or stderr, not
 * into telemetry, not into the feedback ring (`rdc feedback report --last`), not into the job ticket store a command
 * job writes, and not onto the machine as the licence to install (that is the server's new one). The reads run for real
 * here, through a fake executor and a fake connection, so the blob takes the path renet's answer takes.
 */

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const executeMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const execMock = vi.hoisted(() => vi.fn());
const trackErrorMock = vi.hoisted(() => vi.fn());
const telemetryOtherMock = vi.hoisted(() => vi.fn());

const GUID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const MACHINE_ID = 'a'.repeat(64);
// Markers no other text in the CLI contains, so any leak of the blob is found by a substring search.
const HELD = {
  payload: 'SEVMRC1MSUNFTlNFLVBBWUxPQUQtbWFya2VyLTdmM2Q=',
  signature: 'HELD-LICENSE-SIGNATURE-marker-9c41',
  publicKeyId: 'fc6a12b178711e65',
  chainHash: 'HELD-LICENSE-CHAINHASH-marker-2b8e',
};
const MARKERS = [HELD.payload, HELD.signature, HELD.chainHash];
const NEW_LICENSE = {
  payload: 'TkVXLUxJQ0VOU0U=',
  signature: 'new-signature',
  publicKeyId: 'fc6a12b178711e65',
};

vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: executeMock }),
}));
vi.mock('../account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../client-machine-id.js', () => ({
  readLocalMachineId: () => Promise.resolve('client'),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([
        { name: 'repo0', config: { repositoryGuid: GUID, grandGuid: GUID } },
        { name: 'repo1', config: { repositoryGuid: OTHER, grandGuid: OTHER } },
      ]),
  },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (_sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) =>
    fn({ exec: execMock }),
}));
vi.mock('../../telemetry/telemetry.js', () => ({
  telemetryService: new Proxy(
    { trackError: trackErrorMock },
    {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : telemetryOtherMock,
    }
  ),
}));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionServerUrl: () => 'https://account.example.org',
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `[${key} ${JSON.stringify(vars)}]` : `[${key}]`,
}));

import {
  installStderrTap,
  readRing,
  recordCommand,
  resetStderrTail,
  ringFilePath,
  uninstallStderrTap,
} from '../../feedback/ring.js';
import { runCommandJob, setCommandJobDeps } from '../../jobs/command-job.js';
import { TicketStore } from '../../jobs/ticket-store.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';

/** What renet's `license-scan` job answers: the dates of the licence held on GUID, none on OTHER, and no signed licence. */
const SCAN = [
  {
    repositoryGuid: GUID,
    requestedSizeGb: 1,
    currentRefreshRecommendedAt: '2000-01-01T00:00:00.000Z',
    currentHardExpiresAt: '2099-01-01T00:00:00.000Z',
  },
  { repositoryGuid: OTHER, requestedSizeGb: 1 },
];

/** What `license-scan --with-license` answers on the connection: the same entries with the held licence on GUID. */
const HELD_SCAN = SCAN.map((entry) =>
  entry.repositoryGuid === GUID ? { ...entry, currentLicense: HELD } : entry
);

/** The connection: the machine id, and the held licences for the flagged scan only. */
function fakeExec(command: string): Promise<string> {
  if (command.includes('--with-license')) return Promise.resolve(JSON.stringify(HELD_SCAN));
  return Promise.resolve(`${MACHINE_ID}\n`);
}

/** The payloads of every `license-write` job (what is installed on the machine). */
const writes: string[] = [];

function fakeExecute(options: { commandKind?: { name: string; payload?: string } }) {
  const name = options.commandKind?.name;
  if (name === 'license-write') writes.push(options.commandKind?.payload ?? '');
  const stdout = name === 'license-scan' ? JSON.stringify(SCAN) : '[]';
  return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout, stderr: '' });
}

const refresh = () =>
  refreshRepoLicensesBatch(
    'hostinger',
    {} as never,
    'key',
    undefined,
    {} as never,
    undefined,
    undefined,
    { adoptOrigin: true }
  );

function expectNoBlob(text: string, where: string): void {
  for (const marker of MARKERS) {
    expect(text.includes(marker), `${where} carries the held licence`).toBe(false);
  }
}

/** Every file under `dir`, read as text. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [readFileSync(full, 'utf8')];
  });
}

let printed: string;
let state: string;
let previousState: string | undefined;

beforeEach(() => {
  executeMock.mockReset().mockImplementation(fakeExecute);
  execMock.mockReset().mockImplementation(fakeExec);
  fetchMock.mockReset();
  trackErrorMock.mockReset();
  telemetryOtherMock.mockReset();
  writes.length = 0;
  printed = '';
  const capture = (chunk: unknown) => {
    printed += String(chunk);
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(capture as never);
  vi.spyOn(process.stderr, 'write').mockImplementation(capture as never);
  vi.spyOn(console, 'log').mockImplementation((...args) => capture(args.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...args) => capture(args.join(' ')));
  vi.spyOn(console, 'warn').mockImplementation((...args) => capture(args.join(' ')));
  previousState = process.env.XDG_STATE_HOME;
  state = mkdtempSync(path.join(tmpdir(), 'blob-confinement-'));
  process.env.XDG_STATE_HOME = state;
  resetStderrTail();
  installStderrTap();
});

afterEach(() => {
  uninstallStderrTap();
  if (previousState === undefined) delete process.env.XDG_STATE_HOME;
  else process.env.XDG_STATE_HOME = previousState;
  rmSync(state, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("the scan's currentLicense stays between renet and the account server", () => {
  it('is sent in the batch request, only for its repository, and the machine gets the new licence', async () => {
    fetchMock.mockResolvedValue({
      results: [
        { repositoryGuid: GUID, status: 'refreshed', license: NEW_LICENSE },
        { repositoryGuid: OTHER, status: 'issued', license: NEW_LICENSE },
      ],
    });
    const result = await refresh();
    expect(result.refreshed).toBe(1);
    // The scan job names the datastore and nothing else, so it cannot ask renet for the signed licence.
    const scanCall = executeMock.mock.calls.find(
      ([options]) => options.commandKind?.name === 'license-scan'
    );
    expect(scanCall?.[0]).toMatchObject({ captureOutput: true });
    expect(Object.keys(scanCall?.[0].commandKind.args)).toEqual(['datastore']);
    // The licence is read as root over the held connection, on every attached datastore.
    expect(execMock.mock.calls.map(([command]) => command)).toContain(
      `sudo -n 'renet' repository license-scan --datastore '${WK_DATASTORE_PATH}' --all-datastores --with-license --output json`
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe('/account/api/v1/licenses/activate-repo-batch');
    const repos = request.body.repos as { repositoryGuid: string; currentLicense?: unknown }[];
    expect(repos.find((r) => r.repositoryGuid === GUID)?.currentLicense).toEqual(HELD);
    expect(repos.find((r) => r.repositoryGuid === OTHER)?.currentLicense).toBeUndefined();
    // What is installed on the machine is the server's new licence, never the one presented.
    expect(writes).toHaveLength(2);
    for (const payload of writes) {
      expectNoBlob(payload, 'a license-write job');
      expect(JSON.parse(payload).license).toEqual(NEW_LICENSE);
    }
  });

  it('passes through no job: neither what a job is given nor what it answers carries it', async () => {
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: NEW_LICENSE }],
    });
    await refresh();
    // Control: the licence was read and sent, so its absence below is not an empty run.
    expect(JSON.stringify(fetchMock.mock.calls)).toContain(HELD.signature);
    expect(executeMock.mock.calls.length).toBeGreaterThan(0);
    expectNoBlob(JSON.stringify(executeMock.mock.calls), 'a job');
    const answers = await Promise.all(executeMock.mock.results.map((r) => r.value));
    expectNoBlob(JSON.stringify(answers), "a job's output");
  });

  it('is not taken from a job answer that carries one', async () => {
    executeMock.mockImplementation((options: { commandKind?: { name: string } }) =>
      Promise.resolve({
        success: true,
        exitCode: 0,
        durationMs: 1,
        stdout: options.commandKind?.name === 'license-scan' ? JSON.stringify(HELD_SCAN) : '[]',
      })
    );
    execMock.mockResolvedValue(`${MACHINE_ID}\n`);
    fetchMock.mockResolvedValue({ results: [] });
    await refresh();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectNoBlob(JSON.stringify(fetchMock.mock.calls), 'a request built from a job answer');
  });

  it.each([
    [
      'the read fails with the scan in its message',
      () => Promise.reject(new Error(`Command exited with code 1: ${JSON.stringify(HELD_SCAN)}`)),
    ],
    ['the answer is not JSON', () => Promise.resolve(`[${JSON.stringify(HELD)}`)],
    ['the answer starts with the licence', () => Promise.resolve(HELD.payload)],
  ])('still refreshes without a proof, and shows no part of it, when %s', async (_name, answer) => {
    execMock.mockImplementation((command: string) =>
      command.includes('--with-license') ? answer() : fakeExec(command)
    );
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: NEW_LICENSE }],
    });
    const result = await refresh();
    expect(result.refreshed).toBe(1);
    expectNoBlob(JSON.stringify(fetchMock.mock.calls), 'the request');
    // Control: the failed read is recorded, without what it read.
    expect(trackErrorMock).toHaveBeenCalledTimes(1);
    const [error, attributes] = trackErrorMock.mock.calls[0];
    expect(attributes).toEqual({ operation: 'license.read_held_licenses' });
    expectNoBlob(`${error.message} ${error.stack} ${String(error.cause)}`, 'telemetry errors');
    expectNoBlob(printed, 'stdout/stderr');
  });

  it('is not read when no repository holds a licence', async () => {
    executeMock.mockImplementation((options: { commandKind?: { name: string } }) =>
      Promise.resolve({
        success: true,
        exitCode: 0,
        durationMs: 1,
        stdout:
          options.commandKind?.name === 'license-scan'
            ? JSON.stringify([{ repositoryGuid: GUID, requestedSizeGb: 1 }])
            : '[]',
      })
    );
    fetchMock.mockResolvedValue({ results: [] });
    await refresh();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(execMock.mock.calls.some(([command]) => command.includes('license-scan'))).toBe(false);
  });

  it('is absent from the batch result, the terminal and telemetry when the batch succeeds', async () => {
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: NEW_LICENSE }],
      overLimit: { machineId: MACHINE_ID, activeMachines: 4, maxMachines: 3 },
    });
    const result = await refresh();
    expectNoBlob(JSON.stringify(result), 'the batch result');
    // Control: the over-limit notice did reach the terminal, so the capture is live.
    expect(printed).toContain('warnings.machinesOverLimitNotice');
    expectNoBlob(printed, 'stdout/stderr');
    expectNoBlob(JSON.stringify(trackErrorMock.mock.calls), 'telemetry errors');
    expectNoBlob(JSON.stringify(telemetryOtherMock.mock.calls), 'telemetry');
  });

  it('is absent from the failures, the error sample, the terminal and the feedback ring when the server refuses', async () => {
    fetchMock.mockResolvedValue({
      results: [
        {
          repositoryGuid: GUID,
          status: 'failed',
          error: 'This license has already covered 3 different machines this calendar month (UTC).',
          code: 'MONTHLY_MACHINES_REACHED',
          details: { count: 3, limit: 3, perLicense: 3, licenses: 1 },
        },
        { repositoryGuid: OTHER, status: 'failed', error: 'Machine limit (1) reached' },
      ],
      overLimit: { machineId: MACHINE_ID, activeMachines: 2, maxMachines: 1 },
    });
    const result = await refresh();
    expect(result.failed).toBe(2);
    expect(result.recoveryFailureMode).toBe('server_rejected_all');
    expectNoBlob(JSON.stringify(result.failures), 'the batch failures');
    expectNoBlob(result.serverErrorSample ?? '', 'the server error sample');
    expectNoBlob(printed, 'stdout/stderr');
    expectNoBlob(JSON.stringify(trackErrorMock.mock.calls), 'telemetry errors');
    expect(writes).toHaveLength(0);

    // The command ends failing with the sample as its message: the ring a feedback report is filled from.
    recordCommand({
      argv: ['plan', 'refresh', '-m', 'hostinger'],
      exitCode: 1,
      errorCode: 'MONTHLY_MACHINES_REACHED',
      errorMessage: result.serverErrorSample,
    });
    const ring = readRing();
    expect(ring).toHaveLength(1);
    // Control: the ring holds the command's stderr tail, so the notice the batch printed is in it.
    expect(ring[0].stderrTail).toContain('warnings.machinesOverLimitNotice');
    expectNoBlob(readFileSync(ringFilePath(), 'utf8'), 'the feedback ring');
  });

  it('is absent from the job ticket store of the command job that ran the scan', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'blob-confinement-jobs-'));
    try {
      const store = new TicketStore('test', dir);
      setCommandJobDeps({
        executor: () => ({
          execute: (options) =>
            Promise.resolve({
              success: true,
              exitCode: 0,
              durationMs: 1,
              state: 'succeeded',
              jobId: 'job-1',
              stdout: options.functionName === 'license-scan' ? JSON.stringify(HELD_SCAN) : '[]',
            }),
        }),
        store: () => store,
        stepDeps: () =>
          Promise.resolve({
            observer: { configName: 'test' },
            warn: () => undefined,
            claim: ({ steps }) =>
              Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
          }),
      });
      const outcome = await runCommandJob(
        'plan refresh',
        {
          functionName: 'license-scan',
          machineName: 'hostinger',
          commandKind: { name: 'license-scan', args: { datastore: WK_DATASTORE_PATH } },
          captureOutput: true,
        },
        []
      );
      expect(outcome.kind).toBe('finished');
      // Control: the store was written (a ticket for the job exists), and none of it carries the blob.
      const files = filesUnder(dir);
      expect(files.length).toBeGreaterThan(0);
      for (const text of files) expectNoBlob(text, 'the job ticket store');
      expectNoBlob(printed, 'stdout/stderr');
    } finally {
      setCommandJobDeps();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

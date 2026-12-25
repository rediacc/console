/** Usage data: nothing leaves a device before a person said yes, and one decision counts for everything rdc starts. */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const accountFetch = vi.hoisted(() => vi.fn());
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: accountFetch }));
const SERVER = 'https://account.example.com';
const login = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock('../../account/subscription-auth.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSubscriptionTokenState: login.state,
  getConfiguredServerUrl: () => 'https://account.example.com',
}));
const setupOtelSdk = vi.hoisted(() => vi.fn());
vi.mock('../telemetry-setup.js', () => ({ setupOtelSdk }));
const pyroscope = vi.hoisted(() => ({
  init: vi.fn(),
  startCpuProfiling: vi.fn(),
  startHeapProfiling: vi.fn(),
  stopCpuProfiling: vi.fn(() => Promise.resolve()),
  stopHeapProfiling: vi.fn(() => Promise.resolve()),
}));
vi.mock('node:module', async (original) => ({
  ...(await original<typeof import('node:module')>()),
  createRequire: () => () => pyroscope,
}));
const askInput = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/prompt.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  askInput,
}));
const agent = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isAgentEnvironment: agent,
}));

import { registerTelemetryCommand } from '../../../commands/telemetry.js';
import { resetConsentLanguageForTests, setConsentLanguage } from '../../core/context-language.js';
import { buildRenetEnv } from '../../executor/renet-command.js';
import { initContainerTelemetry } from '../container-telemetry.js';
import {
  agentTelemetry,
  fetchOtlpCredentials,
  resetOtlpCredentialsCache,
} from '../otlp-credentials.js';
import { startProfiling, stopProfiling } from '../profiling.js';
import { runWithRequestTelemetry } from '../request-telemetry.js';
import { telemetryService } from '../telemetry.js';
import { askTelemetryAtSetup } from '../telemetry-question.js';
import {
  childTelemetryEnv,
  isTelemetryDisabled,
  setOwnContainer,
  TELEMETRY_QUESTION_VERSION,
  telemetryState,
  telemetrySwitchPath,
  writeTelemetryAnswer,
} from '../telemetry-switch.js';

const creds = { user: 'u', pass: 'p' };
const otlp = { endpoint: 'e', ...creds };
const tty = { in: process.stdin.isTTY, err: process.stderr.isTTY };

function terminal(value: boolean): void {
  process.stdin.isTTY = value;
  process.stderr.isTTY = value;
}

beforeEach(() => {
  for (const name of ['CI', 'REDIACC_TELEMETRY_DISABLED', 'REDIACC_EXECUTOR_TARGET', 'REDIACC_YES'])
    vi.stubEnv(name, '');
  setOwnContainer(false);
  rmSync(telemetrySwitchPath(), { recursive: true, force: true });
  resetOtlpCredentialsCache();
  vi.clearAllMocks();
  accountFetch.mockReset().mockResolvedValue({ otlp });
  login.state.mockReturnValue({ kind: 'missing' });
  agent.mockReturnValue(false);
  askInput.mockReset();
  terminal(true);
  setConsentLanguage('en');
});

afterEach(() => {
  resetConsentLanguageForTests();
  setOwnContainer(false);
  rmSync(telemetrySwitchPath(), { recursive: true, force: true });
  process.stdin.isTTY = tty.in;
  process.stderr.isTTY = tty.err;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

function putFile(text: string): void {
  mkdirSync(dirname(telemetrySwitchPath()), { recursive: true });
  writeFileSync(telemetrySwitchPath(), text);
}
const signedIn = () =>
  login.state.mockReturnValue({ kind: 'ready', serverUrl: SERVER, token: { token: 't' } });

describe('the decision on a device', () => {
  it('is off until somebody said yes', () => {
    expect(telemetryState()).toEqual({ enabled: false, reason: 'unanswered', setting: 'unset' });
  });

  it('follows the answer, which is kept with its version, time and language', () => {
    writeTelemetryAnswer('on', 'de', new Date('2026-12-23T12:00:00Z'));
    expect(readFileSync(telemetrySwitchPath(), 'utf8')).toBe(
      `on ${TELEMETRY_QUESTION_VERSION} 2026-12-23T12:00:00.000Z de\n`
    );
    expect(telemetryState()).toMatchObject({
      enabled: true,
      reason: 'setting',
      version: TELEMETRY_QUESTION_VERSION,
      answeredAt: '2026-12-23T12:00:00.000Z',
    });
    writeTelemetryAnswer('off');
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'setting', setting: 'off' });
  });

  it('does not take a yes to an older question', () => {
    putFile('on 2020-01-01 2020-01-01T00:00:00.000Z en\n');
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'outdated' });
  });

  it('lets the environment switch off, never on', () => {
    writeTelemetryAnswer('on');
    vi.stubEnv('REDIACC_TELEMETRY_DISABLED', '1');
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'environment' });
    vi.stubEnv('REDIACC_TELEMETRY_DISABLED', '0');
    writeTelemetryAnswer('off');
    expect(telemetryState().enabled).toBe(false);
    writeTelemetryAnswer('on');
    vi.stubEnv('CI', 'true');
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'ci' });
  });

  it('is off when the answer cannot be read or understood', () => {
    for (const text of ['', 'on', 'yes', '{"telemetry":true}']) {
      putFile(text);
      expect(telemetryState()).toEqual({
        enabled: false,
        reason: 'unreadable',
        setting: 'unreadable',
      });
    }
    rmSync(telemetrySwitchPath());
    mkdirSync(telemetrySwitchPath(), { recursive: true });
    expect(isTelemetryDisabled()).toBe(true);
  });

  it('is no config file: it carries no .json name, so no server list and no sync sees it', () => {
    expect(telemetrySwitchPath().endsWith('.json')).toBe(false);
  });
});

describe.each([
  ['nobody answered', () => undefined],
  ['the answer was no', () => writeTelemetryAnswer('off')],
])('while %s', (_name, given) => {
  beforeEach(() => given());

  it('nothing is asked of the network, no SDK and no profiler start, and renet gets the off signal', async () => {
    signedIn();
    expect(await fetchOtlpCredentials(SERVER)).toBeNull();
    telemetryService.setRuntimeOtlpCredentials(creds);
    await telemetryService.initialize();
    startProfiling('repo list', creds);
    const telemetry = await agentTelemetry();
    expect(accountFetch).not.toHaveBeenCalled();
    expect(setupOtelSdk).not.toHaveBeenCalled();
    expect(pyroscope.init).not.toHaveBeenCalled();
    expect(buildRenetEnv({ isDevelopment: false, telemetry })).toEqual({
      prefix: 'env REDIACC_TELEMETRY_DISABLED=1 ',
      secrets: {},
    });
    expect(childTelemetryEnv()).toEqual({ REDIACC_TELEMETRY_DISABLED: '1' });
  });
});

describe('renet on a server needs the yes of the organization', () => {
  beforeEach(() => writeTelemetryAnswer('on'));

  it('and gets the login with the organization only then, under names an old renet does not read', async () => {
    signedIn();
    accountFetch.mockResolvedValue({ otlp, orgId: 'org-1', servers: true });
    const telemetry = await agentTelemetry();
    expect(accountFetch.mock.calls[0][0]).toBe('/account/api/v1/telemetry/device');
    expect(buildRenetEnv({ isDevelopment: false, telemetry }).secrets).toEqual({
      REDIACC_OTLP_CONSENT_USER: 'u',
      REDIACC_OTLP_CONSENT_PASS: 'p',
      REDIACC_OTLP_CONSENT_ORG: 'org-1',
    });
  });

  it.each([
    ['the owner did not say yes', { otlp, orgId: 'org-1', servers: false }],
    ['the owner switched all devices off', { otlp: null, orgId: 'org-1', servers: false }],
    ['the account server says nothing about it', { otlp, orgId: 'org-1' }],
  ])('not when %s', async (_why, answer) => {
    signedIn();
    accountFetch.mockResolvedValue(answer);
    expect(await agentTelemetry()).toBeNull();
  });

  it('not without a sign-in, which names no organization, and not when the server cannot be asked', async () => {
    expect(await agentTelemetry()).toBeNull();
    expect(accountFetch).toHaveBeenCalledWith('/account/api/v1/telemetry/login', {
      noAuth: true,
      serverUrl: SERVER,
    });
    resetOtlpCredentialsCache();
    signedIn();
    accountFetch.mockRejectedValue(new Error('down'));
    expect(await agentTelemetry()).toBeNull();
  });

  it('and never sends the sign-in to another server than its own', async () => {
    signedIn();
    await fetchOtlpCredentials('https://other.example.com');
    expect(accountFetch).toHaveBeenCalledWith('/account/api/v1/telemetry/login', {
      noAuth: true,
      serverUrl: 'https://other.example.com',
    });
  });
});

describe('the container of the hosted console', () => {
  const inRequest = (org: { orgId: string; servers?: boolean }) =>
    runWithRequestTelemetry(org, () => agentTelemetry());

  it('records on our own systems without asking, but hands the login to renet only after the yes', async () => {
    vi.stubEnv('REDIACC_EXECUTOR_TARGET', 'eu');
    signedIn();
    const plain = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ otlp }));
    await initContainerTelemetry();
    expect(isTelemetryDisabled()).toBe(false);
    // The egress of the container admits this plain GET and refuses the tunnel.
    expect(plain.mock.calls[0][0]).toMatch(/^https:\/\/[^/]+\/account\/api\/v1\/telemetry\/login$/);
    expect(accountFetch).not.toHaveBeenCalled();
    plain.mockRestore();
    expect(await inRequest({ orgId: 'org-1' })).toBeNull();
    expect(await inRequest({ orgId: 'org-1', servers: false })).toBeNull();
    expect(await inRequest({ orgId: 'org-1', servers: true })).toEqual({
      ...creds,
      orgId: 'org-1',
    });
  });

  it.each(['', 'company'])(
    'records nothing on the systems of somebody else (target %j)',
    async (target) => {
      vi.stubEnv('REDIACC_EXECUTOR_TARGET', target);
      await initContainerTelemetry();
      expect(isTelemetryDisabled()).toBe(true);
      expect(accountFetch).not.toHaveBeenCalled();
      expect(await inRequest({ orgId: 'org-1', servers: true })).toBeNull();
    }
  );
});

it('a profiler that already runs stops soon after the switch goes off', async () => {
  vi.useFakeTimers();
  writeTelemetryAnswer('on');
  startProfiling('executor-daemon run', creds);
  expect(pyroscope.startCpuProfiling).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(pyroscope.stopCpuProfiling).not.toHaveBeenCalled();
  writeTelemetryAnswer('off');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(pyroscope.stopCpuProfiling).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(pyroscope.stopCpuProfiling).toHaveBeenCalledTimes(1);
  await stopProfiling();
});

describe('the question at setup', () => {
  beforeEach(() => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['y', 'on'],
    ['N', 'off'],
  ])('stores %s as %s and is not asked again', async (typed, setting) => {
    askInput.mockResolvedValue(typed);
    await askTelemetryAtSetup();
    expect(telemetryState().setting).toBe(setting);
    await askTelemetryAtSetup();
    expect(askInput).toHaveBeenCalledTimes(1);
  });

  it('takes no empty answer, so neither is preselected', async () => {
    askInput.mockResolvedValue('n');
    await askTelemetryAtSetup();
    const pattern = askInput.mock.calls[0][1] as RegExp;
    expect(['', 'yes!', ' '].some((text) => pattern.test(text))).toBe(false);
  });

  it('stores nothing when the person leaves it', async () => {
    askInput.mockRejectedValue(new Error('User force closed the prompt'));
    await askTelemetryAtSetup();
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'unanswered' });
  });

  it.each([
    ['a script', () => terminal(false)],
    ['CI', () => vi.stubEnv('CI', 'true')],
    ['--yes', () => vi.stubEnv('REDIACC_YES', '1')],
    ['an AI agent', () => agent.mockReturnValue(true)],
  ])('is never answered by %s', async (_who, arrange) => {
    arrange();
    askInput.mockResolvedValue('y');
    await askTelemetryAtSetup();
    expect(askInput).not.toHaveBeenCalled();
    vi.stubEnv('CI', '');
    expect(telemetryState()).toMatchObject({ enabled: false, reason: 'unanswered' });
  });
});

describe('rdc telemetry', () => {
  async function run(...argv: string[]): Promise<string> {
    const out: string[] = [];
    const keep = (chunk: unknown) => {
      out.push(String(chunk));
      return true;
    };
    const spies = [
      vi.spyOn(process.stdout, 'write').mockImplementation(keep),
      vi.spyOn(process.stderr, 'write').mockImplementation(keep),
      vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' '))),
    ];
    try {
      const program = new Command().option('-o, --output <format>');
      registerTelemetryCommand(program);
      await program.parseAsync(['telemetry', ...argv], { from: 'user' });
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    return out.join('\n');
  }

  it('on shows the whole question and takes the answer of a person', async () => {
    askInput.mockResolvedValue('y');
    const shown = await run('on');
    expect(shown).toContain('the ID of your organization');
    expect(shown).toContain('/en/telemetry-policy');
    expect(isTelemetryDisabled()).toBe(false);
    askInput.mockResolvedValue('n');
    await run('on');
    expect(isTelemetryDisabled()).toBe(true);
  });

  it('on asks in the language of the person, links the policy in it and keeps it beside the answer', async () => {
    setConsentLanguage('de');
    askInput.mockResolvedValue('y');
    const shown = await run('on');
    expect(shown).toContain('die ID Ihrer Organisation');
    expect(shown).toContain('/de/telemetry-policy');
    expect(askInput.mock.calls[0][0]).toContain('Nutzungsdaten senden?');
    expect(readFileSync(telemetrySwitchPath(), 'utf8')).toMatch(/^on \S+ \S+ de\n$/);
  });

  it('on is refused for an AI agent and a script; off and status are not', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit');
    }) as never);
    agent.mockReturnValue(true);
    await expect(run('on')).rejects.toThrow();
    agent.mockReturnValue(false);
    terminal(false);
    await expect(run('on')).rejects.toThrow();
    exit.mockRestore();
    expect(telemetryState().reason).toBe('unanswered');
    await run('off');
    expect(telemetryState().setting).toBe('off');
  });

  it('status says on or off and why', async () => {
    expect(JSON.parse(await run('status', '--json'))).toMatchObject({
      enabled: false,
      reason: 'unanswered',
      file: telemetrySwitchPath(),
    });
    writeTelemetryAnswer('off');
    expect(await run('status')).toMatch(/off[\s\S]*rdc telemetry off/i);
    vi.stubEnv('REDIACC_TELEMETRY_DISABLED', '1');
    expect(await run('status')).toContain('REDIACC_TELEMETRY_DISABLED');
  });
});

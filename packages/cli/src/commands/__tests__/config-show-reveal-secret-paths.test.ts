import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Every CLI reveal path keeps repo secret values as stubs (PLAN-fu-secrets.md FK1, ruling F12'): `config show --reveal`, `config edit --dump --reveal` and the interactive `config edit --reveal` editor file. Other sensitive values stay revealed, and an untouched stub maps back to the stored value on save. All values here are synthetic.

const { state } = vi.hoisted(() => ({
  state: {
    config: {} as unknown,
    stdout: '',
    printed: [] as unknown[],
    editorFile: '',
    editorEdit: undefined as ((text: string) => string) | undefined,
    saved: undefined as unknown,
  },
}));

vi.mock('node:tty', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:tty')>()),
  isatty: () => true,
}));
// A revealed value saved unchanged reads as a rotation (edit-stubs.ts classifyReplaced) and prompts on the TTY; the prompt is answered `rotate`, and the prompted pointers are kept to prove no repo secret is among them.
vi.mock('node:readline', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:readline')>()),
  createInterface: () => ({
    question: (_q: string, answer: (a: string) => void) => answer('rotate'),
    close: () => undefined,
  }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn(async () => structuredClone(state.config)),
    getCurrentName: () => 'test',
    getResourceState: vi.fn(() => Promise.reject(new Error('no resource state in this test'))),
  },
}));
vi.mock('../../services/config/synced-write.js', () => ({
  isRemoteConfigFile: vi.fn(async () => false),
  updateSyncedConfig: vi.fn((_name: string, fn: (base: unknown) => unknown) => {
    state.saved = fn(structuredClone(state.config));
    return Promise.resolve();
  }),
}));
vi.mock('../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../../utils/editor-launcher.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  openEditor: vi.fn((file: string) => {
    state.editorFile = readFileSync(file, 'utf8');
    if (state.editorEdit) writeFileSync(file, state.editorEdit(state.editorFile));
    return Promise.resolve();
  }),
}));
vi.mock('../../services/core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  currentRequestContext: () => undefined,
  writeStdout: (text: string) => {
    state.stdout += text;
  },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: vi.fn((e: unknown) => {
    throw e instanceof Error ? e : new Error(String(e));
  }),
}));

const { Command } = await import('commander');
const { registerConfigCommands } = await import('../config.js');
const { outputService } = await import('../../services/core/output.js');

const REPO_SECRET = 'SYNTHETIC-repo-secret-value-0000';
const FILE_SECRET = 'SYNTHETIC-repo-file-secret-1111';
const REPO_CREDENTIAL = 'SYNTHETIC-repo-luks-credential';

const CONFIG = {
  schemaVersion: 3,
  id: '11111111-1111-4111-8111-111111111111',
  version: 1,
  defaults: { language: 'en' },
  resources: {
    machines: { m1: { ip: '10.0.0.1', user: 'root', port: 2222 } },
    repositories: {
      app: {
        grand: 'app',
        tags: {
          latest: {
            repositoryGuid: '33333333-3333-4333-8333-333333333333',
            credential: REPO_CREDENTIAL,
            secrets: {
              DB_PASSWORD: { mode: 'env', value: REPO_SECRET },
              TLS_KEY: { mode: 'file', value: FILE_SECRET },
            },
          },
        },
      },
    },
  },
};

const STUB = /<redacted:secret>:[0-9a-f]{8}/;

async function rdc(args: string[]): Promise<void> {
  const program = new Command();
  program.option('-o, --output <format>', '', 'json');
  registerConfigCommands(program);
  await program.parseAsync(['config', ...args], { from: 'user' });
}

function expectNoRepoSecret(text: string): void {
  expect(text).not.toContain(REPO_SECRET);
  expect(text).not.toContain(FILE_SECRET);
}

let isTty: PropertyDescriptor | undefined;

beforeEach(() => {
  state.config = structuredClone(CONFIG);
  state.stdout = '';
  state.printed = [];
  state.editorFile = '';
  state.editorEdit = undefined;
  state.saved = undefined;
  isTty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
  vi.spyOn(outputService, 'print').mockImplementation((data) => {
    state.printed.push(data);
  });
  vi.spyOn(outputService, 'success').mockImplementation(() => undefined);
  vi.spyOn(outputService, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (isTty) Object.defineProperty(process.stdout, 'isTTY', isTty);
  else delete (process.stdout as { isTTY?: boolean }).isTTY;
});

describe('CLI reveal paths keep repo secret values as stubs', () => {
  it('config edit --dump --reveal prints a stub for each repo secret, the credential revealed', async () => {
    await rdc(['edit', '--dump', '--reveal']);
    expectNoRepoSecret(state.stdout);
    expect(state.stdout).toMatch(STUB);
    // The reveal still reveals everything that is not a repo secret value.
    expect(state.stdout).toContain(REPO_CREDENTIAL);
    // The delivery mode is public and stays readable.
    expect(state.stdout).toContain('"mode": "file"');
  });

  it('config edit --reveal writes no repo secret value into the editor file', async () => {
    await rdc(['edit', '--reveal']);
    expect(state.editorFile).not.toBe('');
    expectNoRepoSecret(state.editorFile);
    expect(state.editorFile).toMatch(STUB);
    expect(state.editorFile).toContain(REPO_CREDENTIAL);
  });

  it('config edit --reveal maps an untouched repo secret stub back to the stored value on save', async () => {
    state.editorEdit = (text) => text.replace('"language": "en"', '"language": "de"');
    await rdc(['edit', '--reveal']);
    const saved = state.saved as typeof CONFIG;
    expect(saved.defaults.language).toBe('de');
    expect(saved.resources.repositories.app.tags.latest.secrets.DB_PASSWORD.value).toBe(
      REPO_SECRET
    );
    expect(saved.resources.repositories.app.tags.latest.secrets.TLS_KEY.value).toBe(FILE_SECRET);
    expect(saved.resources.repositories.app.tags.latest.credential).toBe(REPO_CREDENTIAL);
    // The rotation prompt lists the revealed values saved as plaintext, never a repo secret.
    expect(state.stdout).not.toMatch(/secrets\/[A-Z_]+\/value/);
  });

  it('config show --reveal prints no repo secret value', async () => {
    await rdc(['show', '--reveal']);
    expect(state.printed).toHaveLength(1);
    expectNoRepoSecret(JSON.stringify(state.printed));
  });
});

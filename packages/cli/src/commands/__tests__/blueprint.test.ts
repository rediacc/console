/** `rdc blueprint`: the options, where a secret may come from, and what is printed. */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  install: vi.fn(),
  publish: vi.fn(),
  askPassword: vi.fn(),
  print: vi.fn(),
  report: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  isAi: { value: false },
  format: { value: 'json' },
  context: undefined as undefined | Record<string, unknown>,
}));

// The source and not the build, as the tests of the packages read it.
vi.mock('@rediacc/shared/blueprint', () => import('../../../../shared/src/blueprint/index.js'));
vi.mock('../../services/blueprint/install.js', () => ({ installBlueprint: mocks.install }));
vi.mock('../../services/blueprint/publish.js', () => ({ publishBlueprint: mocks.publish }));
vi.mock('../../utils/ai-asking.js', () => ({ isAiAsking: () => mocks.isAi.value }));
vi.mock('../../utils/prompt.js', () => ({ askPassword: mocks.askPassword }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    print: mocks.print,
    report: mocks.report,
    info: mocks.info,
    success: mocks.success,
  },
}));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => mocks.context,
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => mocks.format.value,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/blueprint/catalogue.js', async (original) => {
  const actual = await original<typeof import('../../services/blueprint/catalogue.js')>();
  const { BLUEPRINTS } = await import('../../templates/embedded.generated.js');
  const apps = actual.readPackages(
    Object.fromEntries(
      Object.entries(BLUEPRINTS).map(([slug, { manifest, files }]) => {
        const source = JSON.parse(manifest);
        delete source.notOffered;
        const testedOn = { version: '5.0.0', date: '2026-12-27' };
        const secret = { id: 'mail_password', label: 'The password of the mailbox?', secret: true };
        const asks = slug === 'wordpress' ? [...source.asks, secret] : source.asks;
        return [slug, { files, manifest: JSON.stringify({ ...source, asks, testedOn }) }];
      })
    )
  );
  return {
    ...actual,
    listApps: () => actual.listApps(apps),
    showApp: (word: string) => actual.showApp(word, apps),
    offeredApp: (word: string) => actual.offeredApp(word, apps),
  };
});

import { registerBlueprintCommands } from '../blueprint.js';

const SECRET = 'planted-secret';
const RESULT = {
  app: 'wordpress',
  repository: 'web',
  machine: 'm1',
  sizeGb: 5,
  public: false,
  firstAdmin: {
    user: 'admin',
    file: '.env',
    line: 'PASSWORD_ADMIN',
    command: 'rdc repo cat web --remote-file .env',
  },
  next: 'rdc blueprint publish web',
};

async function rdc(...argv: string[]) {
  const program = new Command().exitOverride();
  program.configureOutput({ writeErr: () => undefined, writeOut: () => undefined });
  registerBlueprintCommands(program);
  await program.parseAsync(['blueprint', ...argv], { from: 'user' });
}
const install = (...more: string[]) =>
  rdc('install', 'wordpress', '--machine', 'm1', '--repo', 'web', ...more);
const printed = () =>
  JSON.stringify([mocks.print, mocks.report, mocks.info, mocks.success].map((f) => f.mock.calls));
const setTerminal = (isTTY: boolean) =>
  Object.defineProperty(process.stdin, 'isTTY', { value: isTTY, configurable: true });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.format.value = 'json';
  mocks.context = undefined;
  mocks.isAi.value = false;
  mocks.install.mockResolvedValue(RESULT);
  mocks.askPassword.mockResolvedValue(SECRET);
  setTerminal(true);
});

describe('list and show', () => {
  it('prints one row for each app as data', async () => {
    await rdc('list');
    const [rows, format] = mocks.print.mock.calls[0];
    expect(format).toBe('json');
    expect(rows.map((row: object) => Object.keys(row))).toEqual([
      ['name', 'does', 'needs'],
      ['name', 'does', 'needs'],
    ]);
  });

  it('prints plain sentences on a terminal', async () => {
    mocks.format.value = 'table';
    await rdc('list');
    await rdc('show', 'WordPress');
    const text = mocks.report.mock.calls.flat().join('\n');
    expect(text).toContain('rdc blueprint install wordpress --machine <machine> --repo <name>');
    expect(text).toContain('The password of the mailbox?');
    expect(text).not.toMatch(/\{\{|sha256|undefined/);
  });

  it('refuses an unknown app', async () => {
    await expect(rdc('show', 'nothing')).rejects.toMatchObject({ code: 'BLUEPRINT_APP' });
  });
});

describe('install', () => {
  it('hands plain answers and hidden ones over apart from each other', async () => {
    await install(
      '--size',
      '10G',
      '--answer',
      'admin_email=me@example.com',
      '--answer',
      'site_title=a=b'
    );
    expect(mocks.askPassword).toHaveBeenCalledTimes(1);
    expect(mocks.install.mock.calls[0][0]).toMatchObject({ slug: 'wordpress' });
    expect(mocks.install.mock.calls[0][1]).toMatchObject({
      machine: 'm1',
      repo: 'web',
      size: '10G',
      answers: { admin_email: 'me@example.com', site_title: 'a=b' },
      secrets: { mail_password: SECRET },
    });
    expect(mocks.print).toHaveBeenCalledWith(RESULT, 'json');
    expect(printed()).not.toContain(SECRET);
  });

  it('says where the password is and how to publish on a terminal', async () => {
    mocks.format.value = 'table';
    await install('--answer', 'admin_email=me@example.com');
    const text = printed();
    expect(text).toContain('rdc repo cat web --remote-file .env');
    expect(text).toContain('rdc blueprint publish web');
    expect(text).not.toContain(SECRET);
  });

  it.each([
    [['--answer', `mail_password=${SECRET}`], 'BLUEPRINT_ANSWER_SECRET'],
    [['--answer', SECRET], 'BLUEPRINT_ANSWER_FORM'],
    [['--answer', `=${SECRET}`], 'BLUEPRINT_ANSWER_FORM'],
    [['--answer', `${SECRET}=x`], 'BLUEPRINT_ANSWER_UNKNOWN'],
    [['--answer', 'site_title=a', '--answer', 'site_title=b'], 'BLUEPRINT_ANSWER_TWICE'],
    [[], 'BLUEPRINT_ANSWER_MISSING'],
  ])(
    'refuses %j without a word of the value and before it asks for a secret',
    async (argv, code) => {
      const error = await install(...argv).catch((caught: unknown) => caught as Error);
      expect(error).toMatchObject({ code });
      expect(String(error)).not.toContain(SECRET);
      expect(mocks.askPassword).not.toHaveBeenCalled();
      expect(mocks.install).not.toHaveBeenCalled();
    }
  );

  it('stops without a terminal and names the question', async () => {
    setTerminal(false);
    await expect(install('--answer', 'admin_email=a@example.com')).rejects.toMatchObject({
      code: 'BLUEPRINT_SECRET_TERMINAL',
      message: expect.stringContaining('The password of the mailbox?'),
    });
    expect(mocks.install).not.toHaveBeenCalled();
  });

  it('hands the reach over, and refuses a word that is none', async () => {
    const answers = ['--answer', 'admin_email=a@example.com'];
    await install(...answers);
    expect(mocks.install.mock.calls[0][1]).not.toHaveProperty('reach');
    await install(...answers, '--reach', 'login');
    expect(mocks.install.mock.calls[1][1]).toMatchObject({ reach: 'login' });
    await expect(install(...answers, '--reach', 'everyone')).rejects.toThrow();
    expect(mocks.install).toHaveBeenCalledTimes(2);
  });

  it('names no publish command for an app that was installed for a sign-in', async () => {
    mocks.format.value = 'table';
    mocks.install.mockResolvedValue({ ...RESULT, next: undefined, reach: 'login' });
    await install('--answer', 'admin_email=a@example.com', '--reach', 'login');
    expect(printed()).not.toContain('blueprint publish');
    expect(printed()).toContain('stays closed');
  });

  it('says of a finished install that nobody can reach the app yet and that it has no backup', async () => {
    mocks.format.value = 'table';
    await install('--answer', 'admin_email=a@example.com');
    expect(printed()).toContain('Nobody can reach it yet.');
    expect(printed()).toContain('The app has no backup yet.');
  });

  it('says that an install goes on by itself, and how to wait for it', async () => {
    mocks.format.value = 'table';
    const running = { job: 'j1-2', command: 'rdc job wait j1-2' };
    mocks.install.mockResolvedValue({ ...RESULT, running });
    await install('--answer', 'admin_email=a@example.com');
    expect(printed()).toContain('The machine goes on by itself');
    expect(printed()).toContain('rdc job wait j1-2');
    expect(mocks.success).not.toHaveBeenCalled();
    expect(printed()).not.toContain('no backup');
  });

  it('mentions services of the machine that belong to no app, only when there are any', async () => {
    mocks.format.value = 'table';
    await install('--answer', 'admin_email=a@example.com');
    expect(printed()).not.toContain('belong to no app');
    mocks.install.mockResolvedValue({ ...RESULT, unownedUnits: 2 });
    await install('--answer', 'admin_email=a@example.com');
    expect(printed()).toContain('Services of this machine that belong to no app: 2.');
  });

  it('asks nothing for an app without hidden questions', async () => {
    setTerminal(false);
    await rdc('install', 'uptime-kuma', '--machine', 'm1', '--repo', 'up');
    expect(mocks.askPassword).not.toHaveBeenCalled();
    expect(mocks.install).toHaveBeenCalledTimes(1);
  });

  describe('served', () => {
    const answers = ['--answer', 'admin_email=a@example.com'];
    const secrets = { mail_password: SECRET };

    it('takes the secrets of a sealed request that a person approved', async () => {
      mocks.context = { proof: { sealed: true, approved: true, secrets } };
      await install(...answers);
      expect(mocks.install.mock.calls[0][1].secrets).toEqual(secrets);
      expect(mocks.askPassword).not.toHaveBeenCalled();
      // The steps are for a person at a terminal, not for a model.
      expect(mocks.info).not.toHaveBeenCalled();
    });

    it.each([
      [undefined],
      [{ sealed: false, approved: true, secrets }],
      [{ sealed: true, approved: false, secrets }],
      [{ sealed: true, approved: true }],
    ])('refuses %j and never asks the terminal of the server', async (proof) => {
      mocks.context = { proof };
      const error = await install(...answers).catch((caught: unknown) => caught as Error);
      expect(error).toMatchObject({ code: 'BLUEPRINT_SECRET_PROOF' });
      expect(String(error)).not.toContain(SECRET);
      expect(mocks.askPassword).not.toHaveBeenCalled();
      expect(mocks.install).not.toHaveBeenCalled();
    });
  });
});

describe('publish', () => {
  it('is no choice of a person when it is served or an AI runs it', async () => {
    mocks.publish.mockResolvedValue({ repository: 'web', machine: 'm1', public: true });
    mocks.context = {};
    await rdc('publish', 'web');
    mocks.context = undefined;
    mocks.isAi.value = true;
    await rdc('publish', 'web');
    expect(mocks.publish.mock.calls).toEqual([
      ['web', false],
      ['web', false],
    ]);
  });

  it('prints the address', async () => {
    const result = { repository: 'web', machine: 'm1', public: true, address: 'https://a.example' };
    mocks.publish.mockResolvedValue(result);
    await rdc('publish', 'web');
    expect(mocks.publish).toHaveBeenCalledWith('web', true);
    expect(mocks.print).toHaveBeenCalledWith(result, 'json');
    mocks.format.value = 'table';
    await rdc('publish', 'web');
    expect(printed()).toContain('The app is public: https://a.example');
  });
});

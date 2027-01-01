/** The first admin of the app packages: made by an ordered step, never by an open setup page, and without a password in any output. Everything runs with stand-ins; no container is started. */

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Blueprint } from '@rediacc/shared/blueprint';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { blueprintSchema } from '../../../../../shared/src/blueprint/manifest.js';
import { BLUEPRINTS } from '../../../templates/embedded.generated.js';
import { type ComposeInput, composeBlueprint } from '../compose.js';

const PACKAGES = path.resolve(import.meta.dirname, '../../../../blueprints');
const INPUTS: Record<string, ComposeInput> = {
  wordpress: { answers: { admin_email: 'me@example.com' } },
  'uptime-kuma': {},
};
const SLUGS = Object.keys(INPUTS);

const read = (slug: string): Blueprint =>
  blueprintSchema.parse(
    JSON.parse(readFileSync(path.join(PACKAGES, slug, 'blueprint.json'), 'utf8'))
  );
const compose = (slug: string, input: ComposeInput = {}) =>
  composeBlueprint(read(slug), { ...INPUTS[slug], ...input });
const servicesOf = (slug: string, input?: ComposeInput) =>
  parse(compose(slug, input).compose).services as Record<
    string,
    { environment?: Record<string, string>; user?: string; profiles?: string[] }
  >;

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'first-admin-'));
  made.push(dir);
  mkdirSync(path.join(dir, 'bin'));
  return dir;
}

function program(dir: string, name: string, body: string) {
  const file = path.join(dir, 'bin', name);
  writeFileSync(file, `#!/bin/bash\n${body}\n`);
  chmodSync(file, 0o755);
}

describe.each(SLUGS)('%s', (slug) => {
  it('makes the admin in the one ordered step, by a program that runs only for it', () => {
    const blueprint = read(slug);
    expect(blueprint.steps?.map((step) => step.id)).toEqual(['first-admin']);
    expect(blueprint.steps?.[0]).toMatchObject({ program: 'setup' });
    expect(blueprint.firstAdmin).toMatchObject({ how: 'step', step: 'first-admin' });
    expect(compose(slug).firstAdmin).toEqual({ user: 'admin', variable: 'PASSWORD_ADMIN' });
  });

  it('gives the password of the admin to the program of the step alone', () => {
    const services = servicesOf(slug);
    const holders = Object.keys(services).filter((name) =>
      JSON.stringify(services[name]).includes('PASSWORD_ADMIN')
    );
    expect(holders).toEqual(['setup']);
    expect(services.setup.profiles).toEqual(['steps']);
  });

  it('is embedded whole, and as not offered while testedOn is absent', () => {
    const { manifest, files } = BLUEPRINTS[slug];
    const { notOffered, ...embedded } = JSON.parse(manifest);
    if (read(slug).testedOn) expect(notOffered).toBeUndefined();
    else expect(notOffered).toMatch(/not tested/);
    expect(blueprintSchema.parse(embedded)).toEqual(read(slug));
    const named = compose(slug).files;
    expect(Object.keys(files)).toEqual(named);
    for (const file of named) {
      expect(files[file]).toBe(readFileSync(path.join(PACKAGES, slug, 'files', file), 'utf8'));
    }
  });

  function repository() {
    const root = folder();
    const repo = path.join(root, 'repo');
    mkdirSync(repo);
    // The stand-in prints the whole password file at the step, as a careless tool could.
    program(
      root,
      'renet',
      'echo "$*" >> "$LOG"\nif [[ "$*" == *" run "* ]]; then cat .env; cat .env >&2; exit "$STEP_CODE"; fi'
    );
    writeFileSync(path.join(repo, 'Rediaccfile'), compose(slug).rediaccfile);
    const log = path.join(root, 'calls');
    const up = (code: number) => {
      writeFileSync(log, '');
      const result = spawnSync('bash', ['-c', 'source ./Rediaccfile && up'], {
        cwd: repo,
        encoding: 'utf8',
        env: {
          PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
          LOG: log,
          STEP_CODE: String(code),
        },
      });
      return {
        code: result.status,
        output: result.stdout + result.stderr,
        calls: readFileSync(log, 'utf8'),
      };
    };
    const passwords = () =>
      readFileSync(path.join(repo, '.env'), 'utf8')
        .trim()
        .split('\n')
        .map((entry) => entry.slice(entry.indexOf('=') + 1));
    return { repo, up, passwords };
  }

  it('ends with an error and no mark when the step fails, and does the step at the next start', () => {
    const { repo, up } = repository();
    const mark = path.join(repo, 'data/.steps/first-admin');
    const failed = up(1);
    expect(failed.code).toBe(1);
    expect(failed.output).toContain('The step first-admin failed.');
    expect(existsSync(mark)).toBe(false);
    expect(up(0).code).toBe(0);
    expect(existsSync(mark)).toBe(true);
    expect(up(0).calls).not.toContain(' run ');
  });

  it.each([0, 1])('shows no password when the step ends with %i', (code) => {
    const { repo, up, passwords } = repository();
    const { output, calls } = up(code);
    expect(passwords().length).toBeGreaterThan(0);
    for (const password of passwords()) {
      expect(password).toMatch(/^[a-f0-9]{48}$/);
      expect(output).not.toContain(password);
      expect(calls).not.toContain(password);
    }
    for (const file of ['.env', 'data/.steps/first-admin.log']) {
      expect(statSync(path.join(repo, file)).mode & 0o777).toBe(0o600);
    }
  });
});

const PLANTED = 'planted0password0of0the0first0admin';

/** The words of the step, as the program in the container gets them. */
function stepWords(slug: string): string[] {
  const step = read(slug).steps?.[0];
  if (!step || !('command' in step)) throw new Error('The step has no command.');
  return step.command.map((text) =>
    text.map((part) => (part.kind === 'text' ? part.text : '')).join('')
  );
}

describe('the command of WordPress', () => {
  function run(env: Record<string, string> = {}) {
    const root = folder();
    program(
      root,
      'wp',
      [
        'printf "%s\\n" "$@" >> "$LOG"',
        'if [[ "$1" == core ]]; then cat > "$LOG.stdin"; cat "$LOG.stdin"; exit "${INSTALL:-0}"; fi',
        'exit "${LOGIN:-0}"',
      ].join('\n')
    );
    const log = path.join(root, 'calls');
    const [command, ...words] = stepWords('wordpress');
    const result = spawnSync(command, words, {
      encoding: 'utf8',
      env: {
        PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
        LOG: log,
        ADMIN_PASSWORD: PLANTED,
        ADMIN_EMAIL: 'me@example.com',
        SITE_TITLE: "it's $(id) mine",
        ...env,
      },
    });
    return {
      code: result.status,
      output: result.stdout + result.stderr,
      words: readFileSync(log, 'utf8').split('\n'),
      stdin: readFileSync(`${log}.stdin`, 'utf8').trim(),
    };
  }

  it('hands the password over on the input, never as a word or in the output', () => {
    const { code, output, words, stdin } = run();
    expect(code).toBe(0);
    expect(stdin).toBe(PLANTED);
    expect(words.join('\n')).not.toContain(PLANTED);
    expect(output).not.toContain(PLANTED);
    expect(words).toContain('--prompt=admin_password');
    expect(words).toContain("--title=it's $(id) mine");
    expect(words).toContain('--url=http://localhost');
  });

  it('takes the public address when there is one', () => {
    expect(run({ SITE_URL: 'https://blog.example.com' }).words).toContain(
      '--url=https://blog.example.com'
    );
  });

  it('fails when the install fails, and when the password does not open the account', () => {
    expect(run({ INSTALL: '1' }).code).not.toBe(0);
    expect(run({ LOGIN: '1' }).code).not.toBe(0);
  });

  it('runs its timer as the user that owns the files', () => {
    expect(servicesOf('wordpress').cron.user).toBe('33:33');
    expect(servicesOf('wordpress').setup.user).toBe('33:33');
  });

  describe('the address', () => {
    const extra = (env: Record<string, string>) =>
      servicesOf('wordpress', env.host ? { publicHost: env.host } : {}).app.environment ?? {};

    it('is told to the app only when there is one', () => {
      expect(extra({})).not.toHaveProperty('SITE_URL');
      expect(extra({ host: 'blog.example.com' }).SITE_URL).toBe('https://blog.example.com');
    });

    it('follows the host name of the request', () => {
      expect(extra({}).WORDPRESS_CONFIG_EXTRA).toContain('HTTP_HOST');
    });
  });
});

describe('the script of Uptime Kuma', () => {
  const SCRIPT = path.join(PACKAGES, 'uptime-kuma/files/first-admin.cjs');

  /** A stand-in for the client library: it answers each event from ANSWERS and writes down what was sent. */
  const CLIENT = `const answers = JSON.parse(process.env.ANSWERS);
exports.io = (url) => {
  const socket = {
    on(event, listener) {
      if (event === 'connect' && !answers.unreachable) setImmediate(listener);
      if (event === 'connect_error' && answers.unreachable) setImmediate(listener, new Error('refused'));
      return socket;
    },
    emit(event, ...rest) {
      const reply = rest.pop();
      require('node:fs').appendFileSync(process.env.LOG, JSON.stringify([event, ...rest]) + '\\n');
      setImmediate(reply, answers[event]);
      return socket;
    },
    close() {},
  };
  return socket;
};
`;

  function run(answers: object) {
    const root = folder();
    const library = path.join(root, 'node_modules/socket.io-client');
    mkdirSync(library, { recursive: true });
    writeFileSync(path.join(library, 'index.js'), CLIENT);
    writeFileSync(path.join(root, 'first-admin.cjs'), readFileSync(SCRIPT, 'utf8'));
    const log = path.join(root, 'events');
    writeFileSync(log, '');
    const result = spawnSync(process.execPath, [path.join(root, 'first-admin.cjs')], {
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        LOG: log,
        ANSWERS: JSON.stringify(answers),
        ADMIN_PASSWORD: PLANTED,
        APP_ADDRESS: 'http://app:3001',
      },
    });
    const output = result.stdout + result.stderr;
    expect(output).not.toContain(PLANTED);
    const events = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((entry) => JSON.parse(entry) as unknown[]);
    return { code: result.status, output, events };
  }

  const names = (events: unknown[][]) => events.map(([event]) => event);

  it('calls the setup, then signs in', () => {
    const { code, events } = run({ needSetup: true, setup: { ok: true }, login: { ok: true } });
    expect(code).toBe(0);
    expect(events).toEqual([
      ['needSetup'],
      ['setup', 'admin', PLANTED],
      ['login', { username: 'admin', password: PLANTED, token: '' }],
    ]);
  });

  it('fails when the app refuses the setup, and does not repeat a password the app sent back', () => {
    const { code, output } = run({
      needSetup: true,
      setup: { ok: false, msg: `weak: ${PLANTED}` },
      login: { ok: true },
    });
    expect(code).toBe(1);
    expect(output).toContain('weak');
  });

  it('accepts an earlier run of its own and refuses an account of somebody else', () => {
    const own = run({ needSetup: false, login: { ok: true } });
    expect(own.code).toBe(0);
    expect(names(own.events)).toEqual(['needSetup', 'login']);
    expect(run({ needSetup: false, login: { ok: false, msg: 'no' } }).code).toBe(1);
  });

  it('fails when the app does not answer', () => {
    expect(run({ unreachable: true }).code).toBe(1);
  });

  it('is told the kind of database, so no page asks for it', () => {
    expect(servicesOf('uptime-kuma').app.environment).toMatchObject({
      UPTIME_KUMA_DB_TYPE: 'sqlite',
    });
  });
});

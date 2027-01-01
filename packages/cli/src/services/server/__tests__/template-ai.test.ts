/**
 * The AI services of the elite template (PLAN-sma-onprem-ai OP7, Design D): the compose is rendered as `docker compose`
 * does (variable interpolation, then the profile filter) against the `AI_*` values the Rediaccfile derives, and asserted
 * on the rendered services. No docker, no GPU: the text is the artifact.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const dir = new URL('../../../../templates/elite/', import.meta.url);
const compose = readFileSync(new URL('docker-compose.yml', dir), 'utf8');
const AI_SERVICES = ['ai-chat', 'ai-embed'] as const;

type Env = Record<string, string | undefined>;

/** The index just past the `}` that closes the `${` opening at `start`, honouring nesting. */
function closeOf(text: string, start: number): number {
  let depth = 1;
  let j = start + 2;
  while (j < text.length && depth > 0) {
    if (text.startsWith('${', j)) {
      depth++;
      j += 2;
    } else {
      if (text[j] === '}') depth--;
      j += 1;
    }
  }
  return j;
}

/** One `NAME`, `NAME:-default` or `NAME:?message` body, resolved against `env`. */
function expand(inner: string, env: Env): string {
  const op = /^([A-Za-z_][A-Za-z0-9_]*)(?::([-?])(.*))?$/s.exec(inner);
  if (!op) throw new Error(`cannot read ${inner}`);
  const [, name, kind, rest] = op;
  const value = env[name] ?? '';
  if (value !== '') return value;
  if (kind === '-') return interpolate(rest, env);
  if (kind === '?') throw new Error(`${name}: ${rest}`);
  return '';
}

/** `${NAME}`, `${NAME:-default}` and `${NAME:?message}`, nested, and `$$` for a literal dollar. */
function interpolate(text: string, env: Env): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text.startsWith('$$', i)) {
      out += '$';
      i += 1;
    } else if (text.startsWith('${', i)) {
      const end = closeOf(text, i);
      out += expand(text.slice(i + 2, end - 1), env);
      i = end - 1;
    } else out += text[i];
  }
  return out;
}

interface Service {
  profiles?: string[];
  command?: string[];
  ports?: unknown;
  labels?: string[];
  devices?: string[];
  environment?: string[];
  image: string;
}

/** The services `docker compose up` would create: interpolated, then the profile filter. */
function render(env: Env): Record<string, Service> {
  const doc = parse(interpolate(compose, env)) as { services: Record<string, Service> };
  const active = (env.COMPOSE_PROFILES ?? '').split(',').filter(Boolean);
  return Object.fromEntries(
    Object.entries(doc.services).filter(
      ([, s]) => !s.profiles || s.profiles.some((p) => active.includes(p))
    )
  );
}

const BASE: Env = {
  ELITE_DOMAIN: 'a.example.com',
  ELITE_STORE_DOMAIN: 'store.example.com',
  TAG: '1',
  RUSTFS_IP: '127.0.0.2',
  RUSTFS_ACCESS_KEY: 'k',
  RUSTFS_SECRET_KEY: 's',
  ACCOUNT_CONFIG_SERVER_KEY: 'c',
};

/** What the Rediaccfile's `up` leaves in the environment of `renet compose`: secrets.env, then `ai_prepare`. */
function composeEnv(
  secrets: Env,
  models = true
): { env: Env; status: number | null; stderr: string } {
  const work = mkdtempSync(join(tmpdir(), 'elite-ai-'));
  writeFileSync(
    join(work, 'secrets.env'),
    `${Object.entries(secrets)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')}\n`
  );
  if (models) {
    mkdirSync(join(work, 'data/ai/models'), { recursive: true });
    writeFileSync(join(work, 'data/ai/models/chat.gguf'), '');
    writeFileSync(join(work, 'data/ai/models/embed.gguf'), '');
  }
  const script =
    'cd "$1"; source "$2"; set -a; source ./secrets.env; set +a; ai_prepare || exit 9; env | grep -E "^(COMPOSE_PROFILES|AI_[A-Z_]+)="';
  const run = spawnSync(
    'bash',
    ['-c', script, 'x', work, fileURLToPath(new URL('Rediaccfile', dir))],
    { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } }
  );
  const env: Env = { ...BASE, ...secrets };
  for (const line of run.stdout.split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) env[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return { env, status: run.status, stderr: run.stderr };
}

const TWELVE_GB: Env = {
  AI_MODE: 'auto',
  AI_MODEL: 'gemma-4-12b-qat',
  AI_QUANT: 'Q4_0',
  AI_SLOTS: '2',
  AI_CTX: '65536',
  AI_KV: 'f16',
};

describe('the elite template AI services', () => {
  it('AI_MODE=off renders no AI service', () => {
    const { env, status } = composeEnv({ AI_MODE: 'off' }, false);
    expect(status).toBe(0);
    const names = Object.keys(render(env));
    expect(names).toEqual(['web', 'rustfs', 'rustfs-init']);
    expect(compose).toContain('profiles: ["ai"]');
  });

  it('an unset AI_MODE is off as well', () => {
    const { env } = composeEnv({}, false);
    expect(Object.keys(render(env)).filter((n) => n.startsWith('ai-'))).toEqual([]);
  });

  it('the 12 GB values render the exact chat line and the embedding server', () => {
    const { env, status, stderr } = composeEnv(TWELVE_GB);
    expect(stderr).toBe('');
    expect(status).toBe(0);
    const services = render(env);
    expect(Object.keys(services)).toEqual(['web', 'rustfs', 'rustfs-init', ...AI_SERVICES]);
    const chat = (services['ai-chat'].command ?? []).join(' ');
    expect(chat).toContain('-c 131072 --parallel 2');
    expect(chat).toContain('--fit off');
    expect(chat).toContain('-ngl 999');
    expect(chat).toContain('--cache-type-k f16 --cache-type-v f16');
    expect(chat).toContain('--model /models/chat.gguf');
    const embed = (services['ai-embed'].command ?? []).join(' ');
    expect(embed).toContain('--model /models/embed.gguf');
    expect(embed).toContain('--embeddings');
    expect(embed).toContain('--fit off');
  });

  it('the KV type and slots follow the AI_* values', () => {
    const { env } = composeEnv({ ...TWELVE_GB, AI_SLOTS: '4', AI_CTX: '32768', AI_KV: 'q8_0' });
    const chat = (render(env)['ai-chat'].command ?? []).join(' ');
    expect(chat).toContain('-c 131072 --parallel 4');
    expect(chat).toContain('--cache-type-k q8_0 --cache-type-v q8_0');
  });

  it('control: neither AI service has a traefik label, a router label or a published port', () => {
    const { env } = composeEnv(TWELVE_GB);
    const services = render(env);
    for (const name of AI_SERVICES) {
      const service = services[name];
      expect(service.ports, `${name} publishes a port`).toBeUndefined();
      const labels = service.labels ?? [];
      expect(
        labels.filter((l) => l.startsWith('traefik.')),
        name
      ).toEqual([]);
      expect(
        labels.filter((l) => l.startsWith('rediacc.domain')),
        name
      ).toEqual([]);
      expect(
        labels.filter((l) => l.startsWith('rediacc.tls')),
        name
      ).toEqual([]);
    }
    expect(compose).not.toMatch(/traefik\./);
  });

  it('the control sees a published port: the checker is not vacuous', () => {
    const { env } = composeEnv(TWELVE_GB);
    const doc = parse(interpolate(`${compose}    ports:\n      - "8080:8080"\n`, env)) as {
      services: Record<string, Service>;
    };
    expect(doc.services['ai-embed'].ports).toBeDefined();
  });

  it('both servers take the CDI grant, the pinned image and the bearer key', () => {
    const { env } = composeEnv(TWELVE_GB);
    const services = render(env);
    for (const name of AI_SERVICES) {
      expect(services[name].devices).toEqual(['nvidia.com/gpu=all']);
      expect(services[name].image).toMatch(
        /^ghcr\.io\/ggml-org\/llama\.cpp:server-cuda-b\d+@sha256:[0-9a-f]{64}$/
      );
      expect(services[name].environment).toEqual([`LLAMA_API_KEY=${env.AI_API_KEY}`]);
    }
    expect(env.AI_API_KEY).toMatch(/^[0-9a-f]{64}$/);
  });

  it('the bearer key is generated once into secrets.env and kept on the next start', () => {
    const work = mkdtempSync(join(tmpdir(), 'elite-ai-'));
    writeFileSync(join(work, 'secrets.env'), 'AI_MODE=auto\nAI_SLOTS=2\nAI_CTX=65536\n');
    mkdirSync(join(work, 'data/ai/models'), { recursive: true });
    for (const f of ['chat', 'embed']) writeFileSync(join(work, `data/ai/models/${f}.gguf`), '');
    const start = () =>
      spawnSync(
        'bash',
        [
          '-c',
          'cd "$1"; source "$2"; set -a; source ./secrets.env; set +a; ai_prepare; echo "$AI_API_KEY"',
          'x',
          work,
          fileURLToPath(new URL('Rediaccfile', dir)),
        ],
        { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } }
      ).stdout.trim();
    const first = start();
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(readFileSync(join(work, 'secrets.env'), 'utf8')).toContain(`AI_API_KEY=${first}`);
    expect(start()).toBe(first);
  });

  it('a missing model file and a bad sizing value stop the start before compose', () => {
    const noModels = composeEnv(TWELVE_GB, false);
    expect(noModels.status).toBe(9);
    expect(noModels.stderr).toContain('data/ai/models/chat.gguf is missing');
    const bad = composeEnv({ ...TWELVE_GB, AI_SLOTS: 'two' });
    expect(bad.status).toBe(9);
    expect(bad.stderr).toContain('AI_SLOTS must be a positive integer');
    const mode = composeEnv({ ...TWELVE_GB, AI_MODE: 'maybe' });
    expect(mode.status).toBe(9);
  });

  it('down and info carry the ai profile so the AI containers stop with the rest', () => {
    const rediaccfile = readFileSync(new URL('Rediaccfile', dir), 'utf8');
    for (const verb of ['down', 'info']) {
      const body = new RegExp(`^${verb}\\(\\) \\{[\\s\\S]*?^\\}`, 'm').exec(rediaccfile)?.[0] ?? '';
      expect(body, verb).toContain('ai_profile');
    }
    expect(/^up\(\) \{[\s\S]*?^\}/m.exec(rediaccfile)?.[0]).toContain('ai_prepare');
  });
});

describe('the folder of the store', () => {
  const rediaccfile = readFileSync(new URL('Rediaccfile', dir), 'utf8');

  /** Runs `store_folder` with a `renet` that carries out the shell line of the container here, with a folder that belongs to `owner`. */
  function handOver(owner: number): string {
    const root = mkdtempSync(join(tmpdir(), 'elite-store-'));
    writeFileSync(
      join(root, 'renet'),
      `#!/bin/bash\nprintf '%s\\n' "$*" > "${root}/asked"\nstat() { echo ${owner}; }\nchown() { echo "chown $*" >> "${root}/done"; }\neval "\${@: -1}"\n`,
      { mode: 0o755 }
    );
    writeFileSync(join(root, 'done'), '');
    const body = /^store_folder\(\) \{\n[\s\S]*?^\}$/m.exec(rediaccfile)?.[0];
    if (!body) throw new Error('store_folder is gone');
    const run = spawnSync('bash', ['-c', `${body}\nstore_folder`], {
      env: { PATH: `${root}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    expect(run.status, run.stderr).toBe(0);
    expect(readFileSync(join(root, 'asked'), 'utf8')).toContain(
      'compose -- run --rm --no-deps --user 0 --entrypoint sh rustfs -c'
    );
    return readFileSync(join(root, 'done'), 'utf8').trim();
  }

  it('is handed to the user of the store once', () => {
    expect(handOver(7111)).toBe('chown -R 10001:10001 /data');
    expect(handOver(10001)).toBe('');
  });

  it('is handed over before the services start', () => {
    const up = /^up\(\) \{\n[\s\S]*?^\}$/m.exec(rediaccfile)?.[0] ?? '';
    expect(up.indexOf('store_folder || return 1')).toBeGreaterThan(up.indexOf('load_images'));
    expect(up.indexOf('store_folder || return 1')).toBeLessThan(up.indexOf('compose -- up -d'));
  });
});

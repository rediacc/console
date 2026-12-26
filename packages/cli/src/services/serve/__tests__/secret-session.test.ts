import { inspect } from 'node:util';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { fenceUntrusted } from '../../ai/untrusted.js';
import * as redactModule from '../../redact/redactor.js';
import { secretSpellings } from '../../redact/spellings.js';
import {
  createSessionRedactor,
  SESSION_REDACTION_FAILED,
  scrubSecrets,
  secretsOfConfig,
} from '../ai-redactor.js';

const REPO_SECRET = 'rq7-Vm2xK9pLw4tYc8NbD3sF';
const WRITE_ONLY = 'zk4Tn8Bv2QmXc7LpW9sRd5Fg';
const CLOUD_TOKEN = 'hz7Qm2vXk9LpR4tYw8NcB3sD6fGjH1aZ';
const FORM_VALUE = 'typed-in-form-Vq3Zr8Lm5Xw';
const KEY_LINES = [
  'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun',
  'VTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u+qKhbwKfBstIs+bMY2Zkp18gnTxK',
] as const;
const PRIVATE_KEY = `-----BEGIN RSA PRIVATE KEY-----\n${KEY_LINES.join('\n')}\n-----END RSA PRIVATE KEY-----\n`;

const CONFIG = {
  credentials: { ssh: { privateKey: PRIVATE_KEY }, cfDnsApiToken: 'cf-dns-token-Zx8Pq2Lm7Wk4' },
  resources: {
    cloudProviders: { hetzner: { apiToken: CLOUD_TOKEN } },
    repositories: {
      shop: {
        grand: 'main',
        tags: {
          main: {
            credential: 'luks-credential-Jh6Gt3Yb9Nm2',
            secrets: {
              DB_PASSWORD: { mode: 'env', value: REPO_SECRET },
              LICENSE_SEAT: { mode: 'env', value: WRITE_ONLY },
            },
          },
        },
      },
    },
  },
} as unknown as RdcConfig;

/** A wrapped redactor whose masking throws an error that names the text, value included. */
class LeakyRedactor extends redactModule.SecretRedactor {
  override redact(text: string): string {
    throw new Error(`cannot mask ${text}`, { cause: text });
  }

  override redactWithSpans(text: string): redactModule.RedactedText {
    throw new Error(`cannot mask ${text}`, { cause: text });
  }
}

function leakyRedactor(input: redactModule.RedactorInput = {}): redactModule.SecretRedactor {
  return new LeakyRedactor(input);
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}

function captureConsole<R>(run: () => R): { result: R; logs: string[] } {
  const logs: string[] = [];
  const spies = (['log', 'error', 'warn', 'info', 'debug'] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    })
  );
  try {
    return { result: run(), logs };
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

function session() {
  return createSessionRedactor({ config: CONFIG });
}

describe('the session redactor', () => {
  it('masks a repo secret, an ssh key body, a cloud token and a form-typed value in a tool result', () => {
    const s = session();
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    const out = s.redact(
      [`db ${REPO_SECRET}`, ...KEY_LINES, `token ${CLOUD_TOKEN}`, `typed ${FORM_VALUE}`].join('\n')
    );
    for (const secret of [REPO_SECRET, ...KEY_LINES, CLOUD_TOKEN, FORM_VALUE]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('⟦secret:');
  });

  it('masks the same four values on the tool-result path: the fence the model reads', () => {
    const s = session();
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    const toolOutput = [
      `DB_PASSWORD is ${REPO_SECRET}`,
      ...KEY_LINES,
      `{"apiToken": "${CLOUD_TOKEN}"}`,
      `echo ${FORM_VALUE}`,
    ].join('\n');
    const fenced = fenceUntrusted(toolOutput, s).text;
    for (const secret of [REPO_SECRET, ...KEY_LINES, CLOUD_TOKEN, FORM_VALUE]) {
      expect(fenced).not.toContain(secret);
    }
    expect(fenced).toContain('DB_PASSWORD is');
  });

  it('carries no value in its spans, its serialised form or its inspected form', () => {
    const s = session();
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    const { text, spans } = s.redactWithSpans(`a ${REPO_SECRET} b ${FORM_VALUE}`);
    expect(spans.length).toBe(2);
    const surfaces = [text, JSON.stringify(spans), JSON.stringify(s), inspect(s, { depth: 8 })];
    for (const surface of surfaces) {
      for (const secret of [FORM_VALUE, REPO_SECRET, CLOUD_TOKEN, WRITE_ONLY, ...KEY_LINES]) {
        expect(surface).not.toContain(secret);
      }
    }
  });

  it('masks a write-only secret whose name does not sound secret, env-style and JSON-style', () => {
    const s = createSessionRedactor({ config: CONFIG, secretNames: [] });
    const env = s.redact('LICENSE_SEAT=seat-9f8e7d\nHOST=a.example.com');
    expect(env).not.toContain('seat-9f8e7d');
    expect(env).toContain('HOST=a.example.com');
    const json = s.redact('{"LICENSE_SEAT": "seat-9f8e7d", "HOST": "a.example.com"}');
    expect(json).not.toContain('seat-9f8e7d');
    expect(json).toContain('a.example.com');
    expect(s.redact(`x ${WRITE_ONLY}`)).not.toContain(WRITE_ONLY);
  });

  it('masks every spelling of a value, in every string of a nested value', () => {
    const s = session();
    const spellings = secretSpellings(FORM_VALUE);
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    const scrubbed = s.scrub({ a: [`x ${spellings.join(' ')}`], b: { c: FORM_VALUE }, n: 3 });
    const seen = JSON.stringify(scrubbed);
    for (const spelling of spellings) expect(seen).not.toContain(spelling);
    expect((scrubbed as { n: number }).n).toBe(3);
  });

  it('never narrows: a value learned stays masked', () => {
    const s = session();
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    s.learn([]);
    expect(s.redact(FORM_VALUE)).not.toContain(FORM_VALUE);
  });

  it('scrubSecrets masks the given values through the one redactor', () => {
    expect(scrubSecrets(`x ${FORM_VALUE}`, [FORM_VALUE])).not.toContain(FORM_VALUE);
    expect(scrubSecrets('plain', [])).toBe('plain');
  });

  it('reads secrets out of a config, labelled by pointer, without the values in the labels', () => {
    const found = secretsOfConfig(CONFIG);
    expect(found.map((f) => f.value)).toEqual(
      expect.arrayContaining([REPO_SECRET, WRITE_ONLY, CLOUD_TOKEN, PRIVATE_KEY.trim()])
    );
    for (const { label, value } of found) expect(label).not.toContain(value);
  });

  it('control: an error inside the redactor carries no value and logs none', () => {
    const logs: string[] = [];
    const spies = (['log', 'error', 'warn', 'info', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      })
    );
    const s = session();
    s.learn([{ value: FORM_VALUE, label: 'form/token' }]);
    const circular: Record<string, unknown> = { v: FORM_VALUE };
    circular.self = circular;
    let thrown: unknown;
    try {
      s.scrub(circular);
    } catch (error) {
      thrown = error;
    }
    for (const spy of spies) spy.mockRestore();
    expect(thrown).toBeInstanceOf(Error);
    const text = `${(thrown as Error).message}\n${(thrown as Error).stack}\n${logs.join('\n')}`;
    for (const secret of [FORM_VALUE, REPO_SECRET, CLOUD_TOKEN, ...KEY_LINES]) {
      expect(text).not.toContain(secret);
    }
  });

  it('control: a failure deep in the wrapped redactor that names the value reaches neither the error nor the log', () => {
    const create = vi.spyOn(redactModule, 'createRedactor').mockImplementation(leakyRedactor);
    const { result: errors, logs } = captureConsole(() => {
      const s = session();
      return [
        () => s.redact(`leak ${REPO_SECRET}`),
        () => s.redactWithSpans(`leak ${REPO_SECRET}`),
        () => s.scrub({ v: `leak ${REPO_SECRET}` }),
      ].map(thrownBy);
    });
    create.mockRestore();
    for (const error of errors) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(SESSION_REDACTION_FAILED);
      expect((error as Error).cause).toBeUndefined();
      expect(`${(error as Error).stack}\n${inspect(error)}`).not.toContain(REPO_SECRET);
    }
    for (const line of logs) expect(line).not.toContain(REPO_SECRET);
  });
});

describe('the session fence key', () => {
  it('fences the same text to the same token within one session, and differently across sessions', () => {
    const one = createSessionRedactor();
    const two = createSessionRedactor();
    const text = 'disk 91% full';
    expect(fenceUntrusted(text, one).token).toBe(fenceUntrusted(text, one).token);
    expect(fenceUntrusted(text, one).token).not.toBe(fenceUntrusted(text, two).token);
  });

  it('keeps its key when a caller writes into the one it read', () => {
    const session = createSessionRedactor();
    const before = Buffer.from(session.fenceKey);
    session.fenceKey.fill(0);
    expect(Buffer.from(session.fenceKey).equals(before)).toBe(true);
  });

  it('carries the key through an accessor, so no serialisation of the session holds it', () => {
    const session = createSessionRedactor();
    expect(session.fenceKey.byteLength).toBe(32);
    expect(Object.keys(session)).not.toContain('fenceKey');
    expect(JSON.stringify(session)).not.toContain(Buffer.from(session.fenceKey).toString('hex'));
  });
});

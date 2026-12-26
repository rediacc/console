/**
 * The three defects the live CL1 install run found: `--image-file` shipped no manifest, a failing
 * inner step hid its stderr, and the install help never named `--accept-terms`.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));

import { WK_IMAGE_REGISTRY } from '@rediacc/shared/config/well-known.generated';
import { CONSENT_NOTICES, consentNotice } from '@rediacc/shared/legal';
import { rdcMust, ServerError, stderrTail } from '../box.js';
import { imageListText } from '../bundle/manifest.js';
import { placeImage } from '../common.js';
import { withTermsHint } from '../install.js';
import { makeFake } from './fakes.js';

const REF = `${WK_IMAGE_REGISTRY}/server:1.2`;
const WHERE = { repo: 'elite', machine: 'box1', dockerSocket: '/var/run/x.sock' } as never;

describe('--image-file manifest', () => {
  it('ships images/manifest.txt with the same text a bundle writes', async () => {
    const fake = makeFake({});
    await placeImage(fake.deps, WHERE, REF, '/srv/server.tar');
    const uploads = fake.calls.filter((c) => c.startsWith('rdc repo sync upload'));
    expect(uploads).toHaveLength(2);
    expect(uploads[1]).toContain('--remote-file images/manifest.txt');
    const local = /--local (\S+)/.exec(uploads[1])?.[1] ?? '';
    expect(fake.files[local]).toBe(
      imageListText([{ file: 'images/server.tar', ref: REF, digest: '', sha256: '' }])
    );
    expect(fake.files[local]).toBe(`server.tar ${REF}\n`);
  });
});

describe('the repo-create terms hint (review 45f1fed3.2, 45f1fed3.3)', () => {
  it.each(Object.keys(CONSENT_NOTICES) as (keyof typeof CONSENT_NOTICES)[])(
    'is appended to the Terms refusal of an unattended run in %s',
    async (language) => {
      const refusal = consentNotice('cli-flag-unattended', language);
      const deps = { rdc: () => Promise.resolve({ code: 1, stdout: '', stderr: `${refusal}\n` }) };
      const failure = await rdcMust(deps as never, ['repo', 'create', 'x']).catch(
        (e: unknown) => e
      );
      expect(failure).toBeInstanceOf(ServerError);
      const hinted = withTermsHint(failure);
      expect((hinted as Error).message).toContain('commands.server.install.termsHint');
    }
  );

  it('is not appended to any other failure', () => {
    const disk = new ServerError('rdc failed: No space left on device');
    expect(withTermsHint(disk)).toBe(disk);
    const words = new ServerError('rdc failed: read the terms of service of the registry');
    expect(withTermsHint(words)).toBe(words);
    const other = new Error('boom');
    expect(withTermsHint(other)).toBe(other);
  });
});

describe('a failing inner step', () => {
  it('names the tail of its stderr and masks secrets', async () => {
    const fake = makeFake({
      rdcFail: 'repo create',
      rdcStderr:
        'noise\nTerms of Service not accepted\nwrite failed: No space left on device\npassword=hunter2',
    });
    const error = await rdcMust(fake.deps, ['repo', 'create', 'elite']).catch((e: Error) => e);
    expect((error as Error).message).toContain('No space left on device');
    expect((error as Error).message).toContain('Terms of Service not accepted');
    expect((error as Error).message).not.toContain('hunter2');
  });

  it('masks the whole credential after a scheme word and a quoted JSON key', () => {
    const bearer = stderrTail('Authorization: Bearer abc123xyz');
    expect(bearer).not.toContain('abc123xyz');
    expect(bearer).not.toContain('Bearer');
    const json = stderrTail('{"password": "hunter2", "user": "bob"}');
    expect(json).not.toContain('hunter2');
    expect(json).toContain('"user": "bob"');
    const single = stderrTail("'token': 's3cr3t value'");
    expect(single).not.toContain('s3cr3t');
  });

  it('leaves a line without a secret keyword, and a keyword-prefixed word, unchanged', () => {
    expect(stderrTail('write failed: No space left on device')).toBe(
      'write failed: No space left on device'
    );
    // `token_count` is a counter, not a credential: the keyword must be the whole key.
    expect(stderrTail('token_count: 5')).toBe('token_count: 5');
  });

  it('keeps the bare message when stderr is empty, and bounds a long one', () => {
    expect(stderrTail('')).toBe('');
    expect(stderrTail('x'.repeat(5000)).length).toBeLessThan(700);
  });
});

describe('install help', () => {
  const en = JSON.parse(
    readFileSync(new URL('../../../i18n/locales/en/cli.json', import.meta.url), 'utf-8')
  );
  it('names --accept-terms', () => {
    expect(en.commands.server.install.help).toContain('--accept-terms');
    expect(en.commands.server.install.termsHint).toContain('--accept-terms');
  });
});

/** One origin for the data bundles (PLAN-fu-detection DT1): the CLI's models root and renet's `DefaultOrigin` are the same URL, and the bundle fetch reads from it whatever the release channel's host is. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WK_PUBLIC_DATA_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { fetchModels, MODELS_ORIGIN } from '../bundle/models.js';
import { FAKE_MODELS, makeFake } from './fakes.js';

const here = dirname(fileURLToPath(import.meta.url));
const goSource = join(here, '../../../../../../private/renet/pkg/models/source_http.go');

function renetDefaultOrigin(): string {
  const match = /const DefaultOrigin = "([^"]+)"/.exec(readFileSync(goSource, 'utf8'));
  if (!match) throw new Error('DefaultOrigin not found in source_http.go');
  return match[1];
}

describe('data bundle origin', () => {
  it('the CLI models root is renet DefaultOrigin without its trailing slash', () => {
    expect(`${MODELS_ORIGIN}/`).toBe(renetDefaultOrigin());
  });

  it('the models root sits on the public data origin', () => {
    expect(MODELS_ORIGIN).toBe(`${WK_PUBLIC_DATA_ORIGIN}/models`);
  });

  it('fetchModels reads every file from the models root, not the release host', async () => {
    const fake = makeFake({ release: FAKE_MODELS });
    const entries = await fetchModels(fake.deps, '/out');
    expect(entries.length).toBeGreaterThan(0);
    expect(
      fake.calls.filter((c) => c.startsWith('release')).every((c) => c.includes(MODELS_ORIGIN))
    ).toBe(true);
  });
});

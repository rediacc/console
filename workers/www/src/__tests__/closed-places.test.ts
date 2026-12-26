/** The download door of the website: closed in Russia, Belarus and North Korea, everything else open to everybody. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import {
  WK_CONTACT_EMAIL,
  WK_SITE_ORIGIN,
} from '../../../../packages/shared/src/config/well-known.generated.js';
import {
  CLOSED_PLACE_STATUS,
  CLOSED_PLACES,
  DOWNLOAD_REFUSAL,
} from '../../../../packages/shared/src/legal/closed-places.js';
import { CLOSED_PAGE } from '../closed-places';
import worker from '../index';

const env = {
  ASSETS: { fetch: vi.fn(() => Promise.resolve(new Response('served', { status: 200 }))) },
};

function hit(
  path: string,
  country?: string,
  method = 'GET',
  host = new URL(WK_SITE_ORIGIN).hostname
) {
  const request = new Request(`https://${host}${path}`, { method });
  if (country) Object.defineProperty(request, 'cf', { value: { country } });
  return worker.fetch(request, env as unknown as Parameters<typeof worker.fetch>[1]);
}

describe('downloads', () => {
  test.each(CLOSED_PLACES)('the install scripts answer 451 in %s', async (country) => {
    for (const path of ['/install.sh', '/install.ps1']) {
      const res = await hit(path, country);
      expect(res.status).toBe(451);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const text = await res.text();
      expect(text).toContain(WK_CONTACT_EMAIL);
      expect(text).toContain('Es geht nicht um Sie oder Ihre Staatsangehörigkeit');
    }
    expect((await hit('/install.sh', country, 'HEAD')).status).toBe(451);
  });

  test('the binaries of a preview too', async () => {
    const preview = 'pv-able-baker-charlie.rediacc.workers.dev';
    expect((await hit('/cli/rdc-linux-x64', 'RU', 'GET', preview)).status).toBe(451);
    expect((await hit('/cli/manifest.json', 'RU', 'GET', preview)).status).toBe(451);
    expect((await hit('/cli/rdc-linux-x64', 'EE', 'GET', preview)).status).toBe(200);
  });

  // The occupied parts of Ukraine, Iran, Syria and Cuba are closed for paid orders only. Tor and an unknown place pass.
  test.each(['EE', 'DE', 'UA', 'IR', 'SY', 'CU', 'T1', 'XX', undefined])(
    'stay open for %s',
    async (country) => {
      expect((await hit('/install.sh', country)).status).toBe(200);
    }
  );

  test('no page is closed: the documentation is free information', async () => {
    for (const path of ['/en/docs/installation', '/ru/docs/installation', '/en/downloads'])
      expect((await hit(path, 'RU')).status, path).toBe(200);
  });

  test('the page where the release host sends a closed country answers 451 to everybody', async () => {
    for (const country of ['RU', 'EE', undefined]) {
      const res = await hit(CLOSED_PAGE, country);
      expect(res.status).toBe(451);
      expect(await res.text()).toBe(DOWNLOAD_REFUSAL);
    }
  });

  test('piped into a shell the answer does nothing', () => {
    expect(execFileSync('sh', { input: DOWNLOAD_REFUSAL }).toString()).toBe('');
  });
});

test('the Cloudflare rule for the release files says the same', () => {
  const file = new URL('../../../../.ci/config/cf-waf-rules.json', import.meta.url);
  const { closedPlaces } = JSON.parse(readFileSync(file.pathname, 'utf8')) as {
    closedPlaces: {
      variant: string;
      countries: string[];
      status: number;
      body: string;
      redirectPath: string;
    };
  };
  // Only the redirect leads to the 451 with the reason; a plain block is a 403 that reads as a failed download.
  expect(closedPlaces.variant).toBe('redirect');
  expect(closedPlaces.countries).toEqual([...CLOSED_PLACES]);
  expect(closedPlaces.status).toBe(CLOSED_PLACE_STATUS);
  expect(closedPlaces.body).toBe(DOWNLOAD_REFUSAL);
  expect(closedPlaces.redirectPath).toBe(CLOSED_PAGE);
});

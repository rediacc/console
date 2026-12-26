import { WK_RELEASES_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { afterEach, describe, expect, it, vi } from 'vitest';

const HEX = 'a'.repeat(64);

function loadFresh() {
  vi.resetModules();
  return import('../mobile-builds.ts');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseChecksum', () => {
  it('reads the hex of a sha256sum line naming the file', async () => {
    const { parseChecksum } = await loadFresh();
    expect(parseChecksum(`${HEX}  rediacc-android-debug.apk\n`, 'rediacc-android-debug.apk')).toBe(
      HEX
    );
  });

  it('refuses a line for another file, a short digest or an empty body', async () => {
    const { parseChecksum } = await loadFresh();
    expect(parseChecksum(`${HEX}  other.apk`, 'rediacc-android-debug.apk')).toBeNull();
    expect(
      parseChecksum(`${'a'.repeat(63)}  rediacc-android-debug.apk`, 'rediacc-android-debug.apk')
    ).toBeNull();
    expect(parseChecksum('', 'rediacc-android-debug.apk')).toBeNull();
  });
});

describe('fetchMobileBuilds', () => {
  it('lists the three builds under mobile/edge with the published checksums', async () => {
    const fetchMock = vi.fn((url: string) => {
      const file =
        url
          .split('/')
          .pop()
          ?.replace(/\.sha256$/, '') ?? '';
      return Promise.resolve(new Response(`${HEX}  ${file}\n`, { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { fetchMobileBuilds } = await loadFresh();
    const builds = await fetchMobileBuilds();
    expect(builds.map((b) => b.file)).toEqual([
      'rediacc-android-debug.apk',
      'rediacc-android-unsigned.aab',
      'rediacc-ios-simulator.zip',
    ]);
    expect(builds[0].url).toBe(`${WK_RELEASES_ORIGIN}/mobile/edge/rediacc-android-debug.apk`);
    expect(builds[0].checksumUrl).toBe(
      `${WK_RELEASES_ORIGIN}/mobile/edge/rediacc-android-debug.apk.sha256`
    );
    expect(builds.every((b) => b.sha256 === HEX)).toBe(true);
    await fetchMobileBuilds();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps every build listed with a null checksum before the first publish', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('Not Found', { status: 404 })))
    );
    const { fetchMobileBuilds } = await loadFresh();
    const builds = await fetchMobileBuilds();
    expect(builds).toHaveLength(3);
    expect(builds.every((b) => b.sha256 === null)).toBe(true);
  });

  it('turns a network failure or a malformed file into a null checksum, loudly', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        call += 1;
        if (call === 1) return Promise.reject(new Error('offline'));
        if (call === 2) return Promise.resolve(new Response('garbage', { status: 200 }));
        return Promise.resolve(new Response('', { status: 503, statusText: 'Unavailable' }));
      })
    );
    const { fetchMobileBuilds } = await loadFresh();
    const builds = await fetchMobileBuilds();
    expect(builds.every((b) => b.sha256 === null)).toBe(true);
    expect(errors).toHaveBeenCalledTimes(3);
  });
});

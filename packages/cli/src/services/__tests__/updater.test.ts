import {
  WK_GH_ORIGIN,
  WK_GH_REPO,
  WK_RELEASES_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import {
  importMldsaPublicKey,
  importMldsaSeed,
  MLDSA65_ALGORITHM,
} from '@rediacc/shared/config-crypto/mldsa65';
import { CLI_CONSENT_TEXTS } from '@rediacc/shared/legal';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  acquireUpdateLock,
  getPlatformKey,
  isSEA,
  isUpdateDisabled,
} from '../../utils/platform.js';
import { readAccountPointer } from '../account/account-pointer.js';
import { resetConsentLanguageForTests, setConsentLanguage } from '../core/context-language.js';
import { PINNED_RELEASE_KEYS, RELEASE_MANIFEST_CONTEXT } from '../update/manifest-signature.js';
// Note: startupUpdateCheck was removed, replaced by background-updater
import {
  checkForUpdate,
  compareVersions,
  downloadFile,
  fetchManifest,
  getManifestUrl,
  getReleasesBaseUrl,
  performUpdate,
  resolveChannel,
} from '../update/updater.js';

vi.mock('../account/account-pointer.js', () => ({
  readAccountPointer: vi.fn(() => ({})),
}));

const mockReleaseLock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../utils/platform.js', () => ({
  isSEA: vi.fn(),
  isUpdateDisabled: vi.fn(),
  getPlatformKey: vi.fn(),
  getOldBinaryPath: vi.fn().mockReturnValue('/usr/local/bin/rdc.old'),
  acquireUpdateLock: vi.fn(),
  STAGED_UPDATE_DIR: '/home/testuser/.cache/rediacc/staged-update',
}));

vi.mock('../update/update-state.js', () => ({
  getStagedBinaryPath: vi
    .fn()
    .mockReturnValue('/home/testuser/.cache/rediacc/staged-update/rdc-0.5.0'),
  readUpdateState: vi.fn().mockResolvedValue({
    schemaVersion: 1,
    lastCheckAt: null,
    lastAttemptAt: null,
    pendingUpdate: null,
    consecutiveFailures: 0,
    lastError: null,
  }),
  writeUpdateState: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../version.js', () => ({
  VERSION: '0.4.42',
}));

// The updater pins the production key, whose private half no test holds, so the tests pin a key of their own beside it.
const testKeys = vi.hoisted((): Record<string, string> => ({}));
vi.mock('../update/manifest-signature.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../update/manifest-signature.js')>();
  return {
    ...real,
    verifiedManifest: (data: unknown) =>
      real.verifiedManifest(data, { ...real.PINNED_RELEASE_KEYS, ...testKeys }),
  };
});

const mockFs = vi.hoisted(() => ({
  open: vi.fn(),
  readFile: vi.fn(),
  unlink: vi.fn().mockResolvedValue(undefined),
  rename: vi.fn().mockResolvedValue(undefined),
  chmod: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('node:fs', () => ({
  promises: mockFs,
}));

const mockHttpsGet = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({
  get: mockHttpsGet,
}));

const mockHttpGet = vi.hoisted(() => vi.fn());
vi.mock('node:http', () => ({
  get: mockHttpGet,
}));

vi.mock('node:crypto', () => ({
  createHash: vi.fn(),
}));

const mockTelemetry = vi.hoisted(() => ({
  telemetryService: {
    trackEvent: vi.fn(),
  },
}));

vi.mock('../telemetry/telemetry.js', () => mockTelemetry);

type EventHandler = (...args: unknown[]) => void;

/** Create a mock HTTP response that emits data/end events asynchronously */
function createMockResponse(
  statusCode: number,
  body: string | Buffer,
  headers: Record<string, string> = {}
) {
  const handlers = new Map<string, EventHandler[]>();
  const res = {
    statusCode,
    headers,
    resume: vi.fn(),
    on(event: string, handler: EventHandler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return res;
    },
    async *[Symbol.asyncIterator]() {
      const chunk = typeof body === 'string' ? Buffer.from(body) : body;
      yield await Promise.resolve(chunk);
    },
  };
  setTimeout(() => {
    const chunk = typeof body === 'string' ? Buffer.from(body) : body;
    const dataHandlers = handlers.get('data');
    if (dataHandlers) {
      for (const h of dataHandlers) h(chunk);
    }
    const endHandlers = handlers.get('end');
    if (endHandlers) {
      for (const h of endHandlers) h();
    }
  }, 0);
  return res;
}

function createMockRequest() {
  return {
    on: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
    setTimeout: vi.fn(),
  };
}

function createErrorRequest(errorMessage = 'ECONNREFUSED') {
  const handlers = new Map<string, EventHandler[]>();
  const req = {
    on(event: string, handler: EventHandler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return req;
    },
    destroy: vi.fn(),
    setTimeout: vi.fn(),
  };
  setTimeout(() => {
    const errorHandlers = handlers.get('error');
    if (errorHandlers) {
      for (const h of errorHandlers) h(new Error(errorMessage));
    }
  }, 0);
  return req;
}

describe('services/updater', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('resolveChannel()', () => {
    const originalEnv = process.env.REDIACC_UPDATE_CHANNEL;

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.REDIACC_UPDATE_CHANNEL;
      } else {
        process.env.REDIACC_UPDATE_CHANNEL = originalEnv;
      }
      vi.mocked(readAccountPointer).mockReset();
      vi.mocked(readAccountPointer).mockReturnValue({});
    });

    // Precedence table: REDIACC_UPDATE_CHANNEL > account.updateChannel > default.
    it('returns REDIACC_UPDATE_CHANNEL env var when set (env wins over config)', () => {
      process.env.REDIACC_UPDATE_CHANNEL = 'edge';
      vi.mocked(readAccountPointer).mockReturnValue({ updateChannel: 'stable' });
      expect(resolveChannel()).toBe('edge');
    });

    it('falls back to config account.updateChannel when env is unset', () => {
      delete process.env.REDIACC_UPDATE_CHANNEL;
      vi.mocked(readAccountPointer).mockReturnValue({ updateChannel: 'edge' });
      expect(resolveChannel()).toBe('edge');
    });

    it('defaults to UPDATE_DEFAULTS.CHANNEL when no signal is present', () => {
      delete process.env.REDIACC_UPDATE_CHANNEL;
      vi.mocked(readAccountPointer).mockReturnValue({});
      expect(resolveChannel()).toBe('edge');
    });
  });

  describe('getReleasesBaseUrl()', () => {
    afterEach(() => {
      vi.mocked(readAccountPointer).mockReset();
      vi.mocked(readAccountPointer).mockReturnValue({});
    });

    it('defaults to the releases origin /cli when config has no releasesUrl', () => {
      vi.mocked(readAccountPointer).mockReturnValue({});
      expect(getReleasesBaseUrl()).toBe(`${WK_RELEASES_ORIGIN}/cli`);
    });

    it('honours a custom releasesUrl from the config', () => {
      vi.mocked(readAccountPointer).mockReturnValue({
        releasesUrl: 'https://on-prem.example.com/releases',
      });
      expect(getReleasesBaseUrl()).toBe('https://on-prem.example.com/releases/cli');
    });

    it('strips trailing slashes from a custom releasesUrl', () => {
      vi.mocked(readAccountPointer).mockReturnValue({
        releasesUrl: 'https://on-prem.example.com/releases/',
      });
      expect(getReleasesBaseUrl()).toBe('https://on-prem.example.com/releases/cli');
    });
  });

  describe('getManifestUrl()', () => {
    const originalEnv = process.env.REDIACC_UPDATE_CHANNEL;

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.REDIACC_UPDATE_CHANNEL;
      } else {
        process.env.REDIACC_UPDATE_CHANNEL = originalEnv;
      }
      vi.mocked(readAccountPointer).mockReset();
      vi.mocked(readAccountPointer).mockReturnValue({});
    });

    it('builds a URL from the explicit channel argument', () => {
      vi.mocked(readAccountPointer).mockReturnValue({});
      expect(getManifestUrl('edge')).toBe(`${WK_RELEASES_ORIGIN}/cli/edge/manifest.json`);
    });

    it('resolves the channel from env when no argument is given', () => {
      process.env.REDIACC_UPDATE_CHANNEL = 'edge';
      vi.mocked(readAccountPointer).mockReturnValue({});
      expect(getManifestUrl()).toBe(`${WK_RELEASES_ORIGIN}/cli/edge/manifest.json`);
    });

    it('combines a custom releasesUrl with the resolved channel', () => {
      delete process.env.REDIACC_UPDATE_CHANNEL;
      vi.mocked(readAccountPointer).mockReturnValue({
        releasesUrl: 'https://on-prem.example.com/releases',
        updateChannel: 'edge',
      });
      expect(getManifestUrl()).toBe('https://on-prem.example.com/releases/cli/edge/manifest.json');
    });
  });

  describe('compareVersions()', () => {
    it('0.4.41 < 0.4.42 returns -1', () => {
      expect(compareVersions('0.4.41', '0.4.42')).toBe(-1);
    });

    it('0.4.42 == 0.4.42 returns 0', () => {
      expect(compareVersions('0.4.42', '0.4.42')).toBe(0);
    });

    it('0.4.43 > 0.4.42 returns 1', () => {
      expect(compareVersions('0.4.43', '0.4.42')).toBe(1);
    });

    it('1.0.0 > 0.99.99 returns 1', () => {
      expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
    });

    it('strips v prefix before comparing', () => {
      expect(compareVersions('v0.4.42', '0.4.42')).toBe(0);
    });

    it('missing patch treated as 0', () => {
      expect(compareVersions('0.4', '0.4.1')).toBe(-1);
    });

    it('1.0.0 > 0.0.1 returns 1', () => {
      expect(compareVersions('1.0.0', '0.0.1')).toBe(1);
    });
  });

  describe('checkForUpdate()', () => {
    beforeEach(() => {
      vi.mocked(isSEA).mockReturnValue(true);
      vi.mocked(isUpdateDisabled).mockReturnValue(false);
    });

    it('checks for updates regardless of install method', async () => {
      vi.mocked(isSEA).mockReturnValue(false);

      const manifest = {
        version: '0.5.0',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: `${WK_GH_ORIGIN}/${WK_GH_REPO}/releases/tag/v0.5.0`,
        binaries: {
          'linux-x64': { url: 'https://example.com/rdc-linux-x64', sha256: 'abc123' },
        },
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      const result = await checkForUpdate();

      expect(result.updateAvailable).toBe(true);
      expect(result.latestVersion).toBe('0.5.0');
      expect(result.currentVersion).toBe('0.4.42');
    });

    it('returns not available when disabled', async () => {
      vi.mocked(isUpdateDisabled).mockReturnValue(true);

      const result = await checkForUpdate();

      expect(result.updateAvailable).toBe(false);
    });

    it('returns available when manifest has newer version', async () => {
      const manifest = {
        version: '0.5.0',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: `${WK_GH_ORIGIN}/${WK_GH_REPO}/releases/tag/v0.5.0`,
        binaries: {
          'linux-x64': { url: 'https://example.com/rdc-linux-x64', sha256: 'abc123' },
        },
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      const result = await checkForUpdate();

      expect(result.updateAvailable).toBe(true);
      expect(result.latestVersion).toBe('0.5.0');
      expect(result.releaseNotesUrl).toBe(`${WK_GH_ORIGIN}/${WK_GH_REPO}/releases/tag/v0.5.0`);
    });

    it('returns not available when manifest has same version', async () => {
      const manifest = {
        version: '0.4.42',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: '',
        binaries: {},
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      const result = await checkForUpdate();

      expect(result.updateAvailable).toBe(false);
    });

    it('says why in the consent language when the release host answers 451, and never throws', async () => {
      setConsentLanguage('de');
      onTestFinished(resetConsentLanguageForTests);
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callback(createMockResponse(451, ''));
          return createMockRequest();
        }
      );
      const result = await checkForUpdate();
      expect(result.updateAvailable).toBe(false);
      expect(result.refusal).toBe(CLI_CONSENT_TEXTS.de.cliUpdateClosedPlace);
    });

    // A 403 comes from a proxy, a mirror or a missing file as well, so it never names a country.
    it.each([403, 503])('keeps a check that failed with %i silent', async (status) => {
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callback(createMockResponse(status, ''));
          return createMockRequest();
        }
      );
      expect((await checkForUpdate()).refusal).toBeUndefined();
    });

    it('returns not available on network error', async () => {
      mockHttpsGet.mockImplementation((_url: string, _opts: unknown, _callback: unknown) => {
        return createErrorRequest();
      });

      const result = await checkForUpdate();

      expect(result.updateAvailable).toBe(false);
    });
  });

  describe('performUpdate()', () => {
    beforeEach(() => {
      vi.mocked(isSEA).mockReturnValue(true);
      vi.mocked(getPlatformKey).mockReturnValue('linux-x64');
      mockReleaseLock.mockClear();
      vi.mocked(acquireUpdateLock).mockResolvedValue(mockReleaseLock);
      Object.defineProperty(process, 'execPath', { value: '/usr/local/bin/rdc', writable: true });
      Object.defineProperty(process, 'platform', { value: 'linux' });
    });

    it('a forced update from a closed country ends with the message, not with a status', async () => {
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callback(createMockResponse(451, ''));
          return createMockRequest();
        }
      );
      setConsentLanguage('en');
      onTestFinished(resetConsentLanguageForTests);
      const result = await performUpdate({ force: true });
      expect(result.success).toBe(false);
      expect(result.refusal).toBe(CLI_CONSENT_TEXTS.en.cliUpdateClosedPlace);
    });

    it('a forced update that gets a 403 ends as a failed download with its status, not as a refusal', async () => {
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callback(createMockResponse(403, ''));
          return createMockRequest();
        }
      );
      const result = await performUpdate({ force: true });
      expect(result).toMatchObject({ success: false, error: 'HTTP 403' });
      expect(result.refusal).toBeUndefined();
    });

    it('returns error when not SEA binary', async () => {
      vi.mocked(isSEA).mockReturnValue(false);

      const result = await performUpdate();

      expect(result.success).toBe(false);
      expect(result.error).toBe('commands.update.errors.notSEA');
    });

    it('returns error when platform is unsupported', async () => {
      vi.mocked(getPlatformKey).mockReturnValue(null);

      const result = await performUpdate();

      expect(result.success).toBe(false);
      expect(result.error).toBe('commands.update.errors.unsupportedPlatform');
    });

    it('returns error when lock cannot be acquired', async () => {
      vi.mocked(acquireUpdateLock).mockResolvedValue(null);

      const result = await performUpdate();

      expect(result.success).toBe(false);
      expect(result.error).toBe('commands.update.errors.lockFailed');
    });

    it('requests the lock with a non-zero wait budget', async () => {
      await performUpdate();
      expect(acquireUpdateLock).toHaveBeenCalledWith(
        expect.objectContaining({ waitMs: expect.any(Number) })
      );
      const call = vi.mocked(acquireUpdateLock).mock.calls[0]?.[0];
      expect(call?.waitMs).toBeGreaterThan(0);
    });

    it('releases lock after completion', async () => {
      const manifest = {
        version: '0.4.42',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: '',
        binaries: {},
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      await performUpdate();

      expect(mockReleaseLock).toHaveBeenCalled();
    });

    it('returns alreadyUpToDate when same version without force', async () => {
      const manifest = {
        version: '0.4.42',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: '',
        binaries: {
          'linux-x64': { url: 'https://example.com/rdc', sha256: 'abc123' },
        },
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      const result = await performUpdate();

      expect(result.success).toBe(true);
      expect(result.fromVersion).toBe('0.4.42');
      expect(result.toVersion).toBe('0.4.42');
    });

    it('returns noBinary when platform has no binary in manifest', async () => {
      const manifest = {
        version: '0.5.0',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: '',
        binaries: {
          'win-x64': { url: 'https://example.com/rdc.exe', sha256: 'abc' },
        },
      };

      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          const res = createMockResponse(200, JSON.stringify(manifest));
          callback(res);
          return createMockRequest();
        }
      );

      const result = await performUpdate({ force: true });

      expect(result.success).toBe(false);
      expect(result.error).toBe('commands.update.errors.noBinary');
      expect(result.toVersion).toBe('0.5.0');
    });

    it('returns checksumMismatch when SHA256 does not match', async () => {
      const binaryContent = Buffer.from('fake-binary-content');

      const manifest = {
        version: '0.5.0',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: '',
        binaries: {
          'linux-x64': { url: 'https://example.com/rdc-linux-x64', sha256: 'wrong_hash' },
        },
      };

      let callCount = 0;
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callCount++;
          if (callCount === 1) {
            callback(createMockResponse(200, JSON.stringify(manifest)));
          } else {
            callback(
              createMockResponse(200, binaryContent, {
                'content-length': String(binaryContent.length),
              })
            );
          }
          return createMockRequest();
        }
      );

      // Mock file handle for download
      const mockFileHandle = {
        write: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      };
      mockFs.open.mockResolvedValue(mockFileHandle);
      mockFs.readFile.mockResolvedValue(binaryContent);

      const { createHash } = await import('node:crypto');
      const mockHashObj = {
        update: vi.fn(),
        digest: vi.fn().mockReturnValue('actual_different_hash'),
      };
      mockHashObj.update.mockReturnValue(mockHashObj);
      vi.mocked(createHash).mockReturnValue(
        mockHashObj as unknown as ReturnType<typeof createHash>
      );

      const result = await performUpdate({ force: true });

      expect(result.success).toBe(false);
      expect(result.error).toBe('commands.update.errors.checksumMismatch');
    });

    it('stages binary on EBUSY instead of failing', async () => {
      const binaryContent = Buffer.from('fake-binary-content');

      const manifest = {
        version: '0.5.0',
        releaseDate: '2026-01-01T00:00:00Z',
        releaseNotesUrl: 'https://example.com/releases/v0.5.0',
        binaries: {
          'linux-x64': { url: 'https://example.com/rdc-linux-x64', sha256: 'correct_hash' },
        },
      };

      let callCount = 0;
      mockHttpsGet.mockImplementation(
        (_url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callCount++;
          if (callCount === 1) {
            callback(createMockResponse(200, JSON.stringify(manifest)));
          } else {
            callback(
              createMockResponse(200, binaryContent, {
                'content-length': String(binaryContent.length),
              })
            );
          }
          return createMockRequest();
        }
      );

      // Mock file handle for download
      const mockFileHandle = {
        write: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      };
      mockFs.open.mockResolvedValue(mockFileHandle);
      mockFs.readFile.mockResolvedValue(binaryContent);

      // Hash matches
      const { createHash } = await import('node:crypto');
      const mockHashObj = {
        update: vi.fn(),
        digest: vi.fn().mockReturnValue('correct_hash'),
      };
      mockHashObj.update.mockReturnValue(mockHashObj);
      vi.mocked(createHash).mockReturnValue(
        mockHashObj as unknown as ReturnType<typeof createHash>
      );

      // Make first rename fail with EBUSY (binary is locked), rest succeed (staging)
      const ebusyError = new Error('EBUSY') as NodeJS.ErrnoException;
      ebusyError.code = 'EBUSY';
      mockFs.rename.mockRejectedValueOnce(ebusyError).mockResolvedValue(undefined);

      const result = await performUpdate({ force: true });

      // Should succeed with staging fallback
      expect(result.success).toBe(true);
      expect(result.toVersion).toBe('0.5.0');
      expect(result.error).toBe('commands.update.errors.binaryBusy');

      // Should track telemetry event for staging
      expect(mockTelemetry.telemetryService.trackEvent).toHaveBeenCalledWith(
        'update.manual.staged',
        { version: '0.5.0' }
      );
    });
  });

  describe('the signed manifest', () => {
    const BINARY = Buffer.from('fake-binary-content');
    const FIELDS = {
      version: '0.5.0',
      releaseDate: '2026-01-01T00:00:00Z',
      releaseNotesUrl: 'https://example.com/releases/v0.5.0',
      binaries: {
        'linux-x64': { url: 'https://example.com/rdc-linux-x64', sha256: 'signed_hash' },
      },
    };
    const SEED = Buffer.from(Uint8Array.from({ length: 32 }, (_, i) => i)).toString('base64');

    /** A manifest signed the way `rediacc_ci.release.sign_manifest` signs one. */
    async function sign(
      fields: Record<string, unknown> = FIELDS,
      {
        context = RELEASE_MANIFEST_CONTEXT,
        payloadKeyId,
      }: { context?: string; payloadKeyId?: string } = {}
    ): Promise<Record<string, unknown> & { signed: Record<string, string> }> {
      const key = await importMldsaSeed(SEED);
      testKeys[key.keyId] = key.publicKeyBase64;
      const payload = Buffer.from(JSON.stringify({ ...fields, keyId: payloadKeyId ?? key.keyId }));
      const algorithm = { name: MLDSA65_ALGORITHM, context: Buffer.from(context) };
      const signature = await crypto.subtle.sign(algorithm, key.privateKey, payload);
      return {
        ...fields,
        signed: {
          algorithm: 'ML-DSA-65',
          keyId: key.keyId,
          payload: payload.toString('base64'),
          signature: Buffer.from(signature).toString('base64'),
        },
      };
    }

    /** Serves `manifest` for the manifest URL and the binary for every other, and makes the binary hash to `sha256`. */
    async function serve(manifest: object, sha256: string) {
      mockHttpsGet.mockImplementation(
        (url: string, _opts: unknown, callback: (res: unknown) => void) => {
          callback(
            url.endsWith('/manifest.json')
              ? createMockResponse(200, JSON.stringify(manifest))
              : createMockResponse(url.endsWith('.delta.json') ? 404 : 200, BINARY)
          );
          return createMockRequest();
        }
      );
      mockFs.open.mockResolvedValue({
        write: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      });
      mockFs.readFile.mockResolvedValue(BINARY);
      mockFs.rename.mockReset().mockResolvedValue(undefined);
      mockFs.unlink.mockReset().mockResolvedValue(undefined);
      const { createHash } = await import('node:crypto');
      const hash = { update: vi.fn(), digest: vi.fn().mockReturnValue(sha256) };
      vi.mocked(createHash).mockReturnValue(hash as unknown as ReturnType<typeof createHash>);
    }

    async function expectRefused(manifest: object) {
      await serve(manifest, 'signed_hash');
      const result = await performUpdate();
      expect(result).toMatchObject({
        success: false,
        error: 'commands.update.errors.badSignature',
      });
      expect(mockFs.rename).not.toHaveBeenCalled();
    }

    beforeEach(() => {
      vi.mocked(isSEA).mockReturnValue(true);
      vi.mocked(isUpdateDisabled).mockReturnValue(false);
      vi.mocked(getPlatformKey).mockReturnValue('linux-x64');
      vi.mocked(acquireUpdateLock).mockResolvedValue(mockReleaseLock);
    });

    it('pins the release-manifest key under its own id', async () => {
      const [[id, key]] = Object.entries(PINNED_RELEASE_KEYS);
      expect(id).toBe('33aae8135d84c062');
      expect((await importMldsaPublicKey(key)).keyId).toBe(id);
    });

    it('installs from a manifest whose signature verifies', async () => {
      await serve(await sign(), 'signed_hash');
      expect(await performUpdate()).toMatchObject({ success: true, toVersion: '0.5.0' });
      expect(mockFs.rename).toHaveBeenCalled();
    });

    it('refuses a bad signature although the binary matches the SHA-256', async () => {
      const manifest = await sign();
      const signature = Buffer.from(manifest.signed.signature, 'base64');
      signature[0] ^= 1;
      manifest.signed.signature = signature.toString('base64');
      await expectRefused(manifest);
      expect(await checkForUpdate()).toMatchObject({
        updateAvailable: false,
        refused: 'commands.update.errors.badSignature',
      });
    });

    it('takes the version and the hash from the signed payload, never from the fields beside it', async () => {
      const manifest = await sign();
      manifest.version = '9.9.9';
      manifest.binaries = {
        'linux-x64': { url: 'https://evil.example/rdc', sha256: 'planted_hash' },
      };
      expect(await fetchedManifest(manifest)).toMatchObject({
        version: '0.5.0',
        binaries: FIELDS.binaries,
      });

      await serve(manifest, 'planted_hash');
      expect(await performUpdate()).toMatchObject({
        success: false,
        error: 'commands.update.errors.checksumMismatch',
      });
    });

    async function fetchedManifest(manifest: object) {
      await serve(manifest, 'signed_hash');
      return await fetchManifest();
    }

    it('refuses a signature made for another purpose', async () => {
      await expectRefused(await sign(FIELDS, { context: 'rediacc/bundle/v1' }));
    });

    it('refuses a key that is not pinned, wherever the manifest came from', async () => {
      const manifest = await sign();
      delete testKeys[manifest.signed.keyId];
      await expectRefused(manifest);
    });

    it('refuses a payload that names another key', async () => {
      await expectRefused(await sign(FIELDS, { payloadKeyId: '33aae8135d84c062' }));
    });

    it('refuses a signed payload that is not a manifest', async () => {
      await expectRefused(await sign({ version: '0.5.0' }));
    });

    it.each([null, 'x', {}, { algorithm: 'Ed25519' }])(
      'refuses a malformed signature block: %j',
      async (signed) => {
        await expectRefused({ ...FIELDS, signed });
      }
    );

    it('still reads a manifest that carries no signature at all', async () => {
      await serve(FIELDS, 'signed_hash');
      expect(await performUpdate()).toMatchObject({ success: true, toVersion: '0.5.0' });
    });
  });

  describe('redirects', () => {
    /** Answers every request with a redirect to `next(url)`, or with the manifest once `next` gives none. */
    function redirect(next: (url: string) => string | undefined) {
      const answer = (url: string, _opts: unknown, callback: (res: unknown) => void) => {
        const location = next(url);
        callback(
          location === undefined
            ? createMockResponse(200, JSON.stringify({ version: '0.5.0', binaries: {} }))
            : createMockResponse(302, '', { location })
        );
        return createMockRequest();
      };
      mockHttpsGet.mockReset().mockImplementation(answer);
      mockHttpGet.mockReset().mockImplementation(answer);
      mockFs.open.mockResolvedValue({
        write: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      });
    }
    const requested = () => mockHttpsGet.mock.calls.map(([url]) => url as string);

    it.each([
      ['the manifest', () => fetchManifest()],
      ['a binary', () => downloadFile('https://example.com/rdc', '/tmp/rdc')],
    ])('refuses to leave https for %s', async (_what, fetch) => {
      redirect((url) => (url.startsWith('https:') ? 'http://mirror.example/file' : undefined));
      await expect(fetch()).rejects.toThrow(/not https/);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it.each([
      ['the manifest', () => fetchManifest()],
      ['a binary', () => downloadFile('https://example.com/rdc', '/tmp/rdc')],
    ])('stops following an endless chain for %s', async (_what, fetch) => {
      redirect((url) => (requested().length > 50 ? undefined : url));
      await expect(fetch()).rejects.toThrow(/redirects/);
      expect(requested()).toHaveLength(6);
    });

    it('follows https redirects, a relative one included', async () => {
      redirect((url) => {
        if (url.endsWith('/manifest.json')) return 'https://cdn.example/a/b';
        return url.endsWith('/a/b') ? '../c' : undefined;
      });
      expect((await fetchManifest()).version).toBe('0.5.0');
      expect(requested().slice(1)).toEqual(['https://cdn.example/a/b', 'https://cdn.example/c']);
    });
  });
});

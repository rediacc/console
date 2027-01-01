import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getServerInstallPath,
  setHostRemotePlatform,
  setHostServerInstallPath,
  setHostServerPorts,
} from '../settings.js';

vi.mock('../../utils/platform.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platform.js')>()),
  getPlatform: () => 'linux',
  isWSL: () => false,
}));

describe('the settings of one host', () => {
  it('stand beside those of the others, and the ports go when the app has none', () => {
    const home = mkdtempSync(join(tmpdir(), 'vscode-settings-'));
    vi.stubEnv('HOME', home);
    const settings = () =>
      JSON.parse(readFileSync(join(home, '.config/Code/User/settings.json'), 'utf8'));
    try {
      setHostServerPorts('one', '61000-61009');
      setHostServerPorts('two', '61010-61019');
      setHostServerInstallPath('one', '/srv/one');
      setHostRemotePlatform('one');
      setHostServerPorts('two', undefined);
      setHostServerPorts('three', undefined);
      expect(settings()).toEqual({
        'remote.SSH.serverPickPortsFromRange': { one: '61000-61009' },
        'remote.SSH.serverInstallPath': { one: '/srv/one' },
        'remote.SSH.remotePlatform': { one: 'linux' },
      });
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe('getServerInstallPath', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('never reads the universal user as a datastore path', () => {
    vi.stubEnv('REDIACC_DATASTORE_PATH', undefined);
    vi.stubEnv('REDIACC_DATASTORE_USER', 'rediacc');
    expect(getServerInstallPath()).toBe(`${WK_DATASTORE_PATH}/.vscode-server`);
  });

  it('never reads a datastore name as a datastore path', () => {
    vi.stubEnv('REDIACC_DATASTORE_PATH', undefined);
    vi.stubEnv('REDIACC_DATASTORE', 'default');
    expect(getServerInstallPath()).toBe(`${WK_DATASTORE_PATH}/.vscode-server`);
  });

  it('takes the datastore path from REDIACC_DATASTORE_PATH', () => {
    vi.stubEnv('REDIACC_DATASTORE', 'default');
    vi.stubEnv('REDIACC_DATASTORE_PATH', '/srv/ds-2');
    vi.stubEnv('REDIACC_DATASTORE_USER', 'rediacc');
    expect(getServerInstallPath()).toBe('/srv/ds-2/.vscode-server');
  });

  it('prefers an explicit datastore path', () => {
    vi.stubEnv('REDIACC_DATASTORE_PATH', '/srv/ds-2');
    expect(getServerInstallPath('/srv/ds-3')).toBe('/srv/ds-3/.vscode-server');
  });
});

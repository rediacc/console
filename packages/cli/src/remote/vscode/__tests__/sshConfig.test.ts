import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// getSSHHome is called at module load time via getSSHConfigPath, so we must mock the platform module before importing sshConfig.
const mockGetSSHHome = vi.fn<() => string>();
// WSL is Linux, so a WSL test names the platform too; every other test keeps the one it runs on.
const mockGetPlatform = vi.fn<() => string>();
const mockIsWSL = vi.fn<() => boolean>(() => false);
const mockWslToWindows = vi.fn<(p: string) => string>((p) => p);

vi.mock('../../utils/platform.js', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('../../utils/platform.js');
  return {
    ...actual,
    getSSHHome: () => mockGetSSHHome(),
    getPlatform: () => mockGetPlatform() ?? (actual.getPlatform as () => string)(),
    isWSL: () => mockIsWSL(),
    wslPathToWindows: (p: string) => mockWslToWindows(p),
  };
});

// Call-through spy: unlinkSync on a directory throws and the production catch swallows it, so only the call itself proves a guard held.
vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return { ...actual, unlinkSync: vi.fn(actual.unlinkSync) };
});

// Now import the functions under test AFTER mock is registered.
const {
  addMachineSSHConfigEntry,
  addSSHConfigEntry,
  buildVSCodeSSHConfigEntry,
  removeMachineSSHConfigEntry,
  removeSSHConfigEntry,
} = await import('../sshConfig.js');

// Every home this file makes is removed after its test, so a run leaves /tmp as it found it (3,623 sshconfig-* directories had piled up by 2026-10-24).
const madeHomes: string[] = [];

let tmpHome: string;

beforeEach(() => {
  tmpHome = join(tmpdir(), `sshconfig-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(tmpHome, { recursive: true });
  madeHomes.push(tmpHome);
  mockGetSSHHome.mockReturnValue(tmpHome);
});

afterEach(() => {
  for (const dir of madeHomes.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.clearAllMocks();
  mockGetPlatform.mockReset();
  mockIsWSL.mockReturnValue(false);
  mockWslToWindows.mockImplementation((p) => p);
});

function readConfigFile(): string {
  const configPath = join(tmpHome, '.ssh', 'config_rediacc');
  if (!existsSync(configPath)) return '';
  return readFileSync(configPath, 'utf8');
}

describe('addMachineSSHConfigEntry', () => {
  it('writes Host rediacc--<name> block with SetEnv REDIACC_MACHINE', () => {
    addMachineSSHConfigEntry({ machineName: 'm1', host: '1.2.3.4', port: 22, sshUser: 'u1' });
    const content = readConfigFile();
    expect(content).toContain('Host rediacc--m1');
    expect(content).toContain('HostName 1.2.3.4');
    expect(content).toMatch(/^ {2}SetEnv .*REDIACC_MACHINE=m1\b/m);
  });

  it('omits IdentityFile and UserKnownHostsFile when not provided', () => {
    addMachineSSHConfigEntry({ machineName: 'm1', host: '1.2.3.4', port: 22, sshUser: 'u1' });
    const content = readConfigFile();
    expect(content).not.toMatch(/IdentityFile\s/);
    expect(content).not.toMatch(/UserKnownHostsFile\s/);
  });

  it('includes REDIACC_TEAM and REDIACC_DATASTORE_PATH when provided', () => {
    addMachineSSHConfigEntry({
      machineName: 'm2',
      host: '10.0.0.1',
      port: 2222,
      sshUser: 'deploy',
      teamName: 'myteam',
      datastore: '/mnt/data',
    });
    const content = readConfigFile();
    expect(content).toMatch(/^ {2}SetEnv .*REDIACC_TEAM=myteam\b/m);
    expect(content).toMatch(/^ {2}SetEnv .*REDIACC_DATASTORE_PATH=\/mnt\/data\b/m);
    expect(content).not.toMatch(/REDIACC_DATASTORE=/);
  });

  it('upserts on second call with different IP', () => {
    addMachineSSHConfigEntry({ machineName: 'm1', host: '1.2.3.4', port: 22, sshUser: 'u1' });
    addMachineSSHConfigEntry({ machineName: 'm1', host: '5.6.7.8', port: 22, sshUser: 'u1' });
    const content = readConfigFile();
    const hostMatches = [...content.matchAll(/^Host rediacc--m1$/gm)];
    expect(hostMatches).toHaveLength(1);
    expect(content).toContain('HostName 5.6.7.8');
    expect(content).not.toContain('HostName 1.2.3.4');
  });

  it('returns the file it wrote, resolved through getSSHHome', () => {
    // Under WSL getSSHHome() is the WINDOWS home, not $HOME, so callers must report this return value rather than assuming ~/.ssh/config_rediacc.
    const winHome = join(tmpdir(), `sshconfig-winhome-${Math.random().toString(36).slice(2)}`);
    mkdirSync(winHome, { recursive: true });
    madeHomes.push(winHome);
    mockGetSSHHome.mockReturnValue(winHome);

    const written = addMachineSSHConfigEntry({
      machineName: 'm1',
      host: '1.2.3.4',
      port: 22,
      sshUser: 'u1',
    });

    expect(written).toBe(join(winHome, '.ssh', 'config_rediacc'));
    expect(existsSync(written)).toBe(true);
  });

  it('removes the block', () => {
    addMachineSSHConfigEntry({ machineName: 'm1', host: '1.2.3.4', port: 22, sshUser: 'u1' });
    removeMachineSSHConfigEntry('m1');
    const content = readConfigFile();
    expect(content).not.toContain('Host rediacc--m1');
  });

  it('preserves an existing rediacc-team-<machine> vscode block', () => {
    // Pre-write a vscode-style block (with identity files) using addSSHConfigEntry directly
    addSSHConfigEntry({
      host: 'rediacc-myteam-m1',
      hostname: '9.9.9.9',
      user: 'vscode',
      port: 22,
      identityFile: '/home/user/.ssh/id_ed25519',
      userKnownHostsFile: '/home/user/.ssh/known_hosts_m1',
    });
    // Now write machine-only block
    addMachineSSHConfigEntry({ machineName: 'm1', host: '1.2.3.4', port: 22, sshUser: 'u1' });
    const content = readConfigFile();
    expect(content).toContain('Host rediacc-myteam-m1');
    expect(content).toContain('Host rediacc--m1');
  });
});

describe('the variables of a host', () => {
  it('stand in one line, since ssh ignores a second one', () => {
    addSSHConfigEntry({
      host: 'rediacc--m1-shop',
      hostname: '192.0.2.1',
      user: 'ops',
      port: 22,
      identityFile: '/k',
      userKnownHostsFile: '/h',
      setEnv: { REDIACC_TEAM: '', REDIACC_REPOSITORY: 'my shop', REDIACC_SHORT_TMPDIR: '1' },
    });
    const lines = readConfigFile().split('\n');
    expect(lines.filter((line) => line.includes('SetEnv'))).toEqual([
      '  SetEnv REDIACC_TEAM= REDIACC_REPOSITORY="my shop" REDIACC_SHORT_TMPDIR=1',
    ]);
  });
});

describe('buildVSCodeSSHConfigEntry', () => {
  it('asks for the short TMPDIR in the session of an app and not on the machine', () => {
    const base = { teamName: '', machineName: 'm1', host: '192.0.2.1', port: 22, sshUser: 'ops' };
    const files = { identityFile: '/k', knownHostsFile: '/h', datastore: '/srv/ds' };
    const app = { repositoryName: 'shop', repositoryPath: '/srv/ds/mounts/g', networkId: '133568' };
    expect(buildVSCodeSSHConfigEntry({ ...base, ...files, ...app }).setEnv).toMatchObject({
      REDIACC_SHORT_TMPDIR: '1',
    });
    expect(buildVSCodeSSHConfigEntry({ ...base, ...files }).setEnv).not.toHaveProperty(
      'REDIACC_SHORT_TMPDIR'
    );
  });
});

describe('removeSSHConfigEntry key cleanup', () => {
  const keysDir = () => join(tmpHome, '.ssh', 'rediacc_keys');
  function writeKey(name: string, content = 'KEY'): string {
    mkdirSync(keysDir(), { recursive: true });
    const p = join(keysDir(), name);
    writeFileSync(p, content);
    return p;
  }
  function addHost(host: string, identityFile: string, known?: string): void {
    addSSHConfigEntry({
      host,
      hostname: '1.2.3.4',
      user: 'u',
      port: 22,
      identityFile,
      userKnownHostsFile: known ?? '',
    });
  }

  it('removes the per-repo key the removed block names', () => {
    const key = writeKey('_ops-worker_vmcheck-base_vc0a');
    addHost('rediacc--ops-worker-vc0a', key);
    removeSSHConfigEntry('rediacc--ops-worker-vc0a');
    expect(existsSync(key)).toBe(false);
    expect(readConfigFile()).not.toContain('rediacc--ops-worker-vc0a');
  });

  it('keeps a key another remaining block still uses', () => {
    const key = writeKey('shared_key');
    addHost('rediacc-a', key);
    addHost('rediacc-b', key);
    removeSSHConfigEntry('rediacc-a');
    expect(existsSync(key)).toBe(true);
    removeSSHConfigEntry('rediacc-b');
    expect(existsSync(key)).toBe(false);
  });

  it('never removes the shared known_hosts file', () => {
    const key = writeKey('t_m_r');
    const hosts = writeKey('t_m_known_hosts');
    addHost('rediacc-t-m-r', key, hosts);
    removeSSHConfigEntry('rediacc-t-m-r');
    expect(existsSync(key)).toBe(false);
    expect(existsSync(hosts)).toBe(true);
  });

  it('never removes a file outside rediacc_keys', () => {
    const outside = join(tmpHome, 'id_ed25519');
    writeFileSync(outside, 'USERKEY');
    addHost('rediacc-x', outside);
    removeSSHConfigEntry('rediacc-x');
    expect(existsSync(outside)).toBe(true);
  });

  it('never removes a same-named file from a lookalike directory', () => {
    const other = join(tmpHome, 'elsewhere', 'rediacc_keys');
    mkdirSync(other, { recursive: true });
    const file = join(other, 'k');
    writeFileSync(file, 'X');
    addHost('rediacc-y', file);
    removeSSHConfigEntry('rediacc-y');
    expect(existsSync(file)).toBe(true);
  });

  it('never removes the rediacc_keys directory or its parent via a dot basename', () => {
    const key = writeKey('k');
    for (const dot of ['.', '..']) {
      addHost(`rediacc-dot${dot.length}`, `${keysDir()}/${dot}`);
      removeSSHConfigEntry(`rediacc-dot${dot.length}`);
    }
    expect(existsSync(key)).toBe(true);
    expect(existsSync(keysDir())).toBe(true);
    expect(vi.mocked(unlinkSync)).not.toHaveBeenCalled();
  });

  it('removes the key when the config names it in the WSL Windows-path form', () => {
    const key = writeKey('t_m_r');
    mockGetPlatform.mockReturnValue('linux');
    mockIsWSL.mockReturnValue(true);
    mockWslToWindows.mockImplementation((p) => p.replace(tmpHome, 'C:\\Users\\dev'));
    addHost('rediacc-wsl', 'C:/Users/dev/.ssh/rediacc_keys/t_m_r');
    removeSSHConfigEntry('rediacc-wsl');
    expect(existsSync(key)).toBe(false);
  });

  it('keeps a key whose Windows-path form lives in another directory under WSL', () => {
    const key = writeKey('t_m_r');
    mockGetPlatform.mockReturnValue('linux');
    mockIsWSL.mockReturnValue(true);
    mockWslToWindows.mockImplementation((p) => p.replace(tmpHome, 'C:\\Users\\dev'));
    addHost('rediacc-wsl2', 'C:/Users/other/.ssh/rediacc_keys/t_m_r');
    removeSSHConfigEntry('rediacc-wsl2');
    expect(existsSync(key)).toBe(true);
  });
});

describe('the blank lines of the file', () => {
  const machine = (machineName: string) =>
    addMachineSSHConfigEntry({ machineName, host: '10.0.0.9', port: 22, sshUser: 'u' });

  it('stay the same however often an alias is written', () => {
    machine('a');
    machine('b');
    const once = readConfigFile();
    expect(once.match(/^Host /gm)).toHaveLength(2);
    for (let i = 0; i < 3; i++) machine('a');
    expect(readConfigFile()).toBe(once);
  });

  it('and nothing is left of a file whose last alias went', () => {
    machine('a');
    removeMachineSSHConfigEntry('a');
    expect(readConfigFile()).toBe('');
    machine('b');
    expect(readConfigFile()).toMatch(/^Host rediacc--b\n/);
  });

  it('go back to one between two blocks in a file that has grown', () => {
    machine('a');
    machine('b');
    machine('c');
    const clean = readConfigFile();
    const grown = clean.replaceAll('\n\n', '\n'.repeat(1400)) + '\n'.repeat(900);
    writeFileSync(join(tmpHome, '.ssh', 'config_rediacc'), grown);
    machine('b');
    expect(readConfigFile()).toBe(clean);
    writeFileSync(join(tmpHome, '.ssh', 'config_rediacc'), grown);
    removeMachineSSHConfigEntry('c');
    expect(readConfigFile()).toBe(`${clean.slice(0, clean.indexOf('\n\nHost rediacc--c'))}\n`);
  });
});

import {
  baseSeedSettings,
  type SeededFile,
  type ServerArtifact,
  type ServerPlatform,
  VSCODE_SERVER_INSTALL_ROOT,
  type VSCodeServerProvider,
} from './types.js';

const VERSION = '4.149.0';

const ARTIFACTS: Record<ServerPlatform, ServerArtifact> = {
  'linux-x64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-amd64.tar.gz`,
    sha256: '2a6afc1696d11214b03ac6114e7a46e87d6454efb022f9d5bee4d1fd10e510c1',
    stripComponents: 1,
  },
  'linux-arm64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-arm64.tar.gz`,
    sha256: 'f9b22c68c3a6a4ecacd06ff6ad800f2913af33c6c87dfa5715f0b54fedbc7067',
    stripComponents: 1,
  },
};

/**
 * code-server (Coder, MIT), alternate provider. No URL-token mode: auth is
 * a password fed via env (cookie session after the login page), so the CLI
 * prints the password on a separate line instead of embedding it in the URL.
 */
export const codeServerProvider: VSCodeServerProvider = {
  id: 'code-server',
  version: VERSION,

  artifact(platform: ServerPlatform): ServerArtifact {
    return ARTIFACTS[platform];
  },

  installDir(): string {
    return `${VSCODE_SERVER_INSTALL_ROOT}/code-server/${VERSION}`;
  },

  serverBinary(): string {
    return `${this.installDir()}/bin/code-server`;
  },

  auth: { kind: 'password-env', envVar: 'PASSWORD' },

  launchArgs({ port, stateDir }): string[] {
    return [
      '--bind-addr',
      `127.0.0.1:${port}`,
      '--user-data-dir',
      `${stateDir}/data`,
      '--auth',
      'password',
      '--disable-telemetry',
      '--disable-update-check',
      '--disable-workspace-trust',
      '--disable-getting-started-override',
    ];
  },

  launchEnv({ password }): Record<string, string> {
    return password ? { PASSWORD: password } : {};
  },

  buildUrl({ base, folder }): string {
    const params = new URLSearchParams();
    params.set('folder', folder);
    return `${base}/?${params.toString()}`;
  },

  readyCheck: { path: '/', expectStatus: [200, 302] },

  seedSettings({ repoName }): SeededFile[] {
    return [{ relPath: 'data/User/settings.json', json: baseSeedSettings(repoName) }];
  },
};

import {
  baseSeedSettings,
  type SeededFile,
  type ServerArtifact,
  type ServerPlatform,
  VSCODE_SERVER_INSTALL_ROOT,
  type VSCodeServerProvider,
} from './types.js';

const VERSION = '4.150.0';

const ARTIFACTS: Record<ServerPlatform, ServerArtifact> = {
  'linux-x64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-amd64.tar.gz`,
    sha256: 'd3f85e164e984c41c763fe15583a3c12644849fa353f10a04c48e96a5a4ff210',
    stripComponents: 1,
  },
  'linux-arm64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-arm64.tar.gz`,
    sha256: 'be3c30e6e4269081324c52347035f1cb50a9f2f7ff22ede7fe5a20a9a8894b59',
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

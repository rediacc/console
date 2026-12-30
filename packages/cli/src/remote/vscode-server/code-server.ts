import {
  baseSeedSettings,
  type SeededFile,
  type ServerArtifact,
  type ServerPlatform,
  VSCODE_SERVER_INSTALL_ROOT,
  type VSCodeServerProvider,
} from './types.js';

const VERSION = '4.151.0';

const ARTIFACTS: Record<ServerPlatform, ServerArtifact> = {
  'linux-x64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-amd64.tar.gz`,
    sha256: '91df6a8166151ff511b353a9e6b55eb07ac510c72f22d1ec2b6283e97a3bdd1a',
    stripComponents: 1,
  },
  'linux-arm64': {
    url: `https://github.com/coder/code-server/releases/download/v${VERSION}/code-server-${VERSION}-linux-arm64.tar.gz`,
    sha256: 'c63a93feaf4f902ca3af7a0ce784777d0a0abbcfcf29376a722406696b75b4ef',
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

  launchArgs({ host, port, stateDir }): string[] {
    return [
      '--bind-addr',
      `${host}:${port}`,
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
